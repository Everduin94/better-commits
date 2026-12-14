import { execFileSync } from "child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import color from "picocolors";
import { chdir } from "process";
import { branch_flags } from "../branch-args";
import { BranchHooks } from "../branch-hooks";
import { get_git_root } from "../utils";
import { build_branch, build_worktree_path } from "../utils/build-branch";
import { validate_branch_name } from "../utils/validate-branch-name";
import { BranchRunnable } from "./branch-runnable";
import { error_message } from "../json-output";
import { BranchResult, OperationResult } from "../utils/json-payload";
import { git_result_output, git_status_message, run_git } from "../json-git";
import { log_error, log_info, log_warning } from "../log";

type CheckoutPlan = Pick<
  BranchResult,
  | "branch"
  | "checkout"
  | "worktree_path"
  | "git_command"
  | "git_argv"
  | "would_create_branch"
>;

export class BranchConfirmPrompt extends BranchRunnable {
  async run(): Promise<void> {
    const branch = build_branch(this.branch_state, this.config);
    const validation_error = validate_branch_name(branch);
    if (validation_error) {
      log_error(validation_error);
      process.exit(1);
    }

    const hooks = new BranchHooks(this.config, this.branch_state);
    const git_options = branch_flags.git_options;
    hooks.run_pre();
    const create_branch = this.#check_existing_branch(branch);
    const git_root = this.#is_worktree
      ? get_git_root(git_options)
      : process.cwd();
    const plan = this.#plan_checkout(
      branch,
      git_options,
      create_branch,
      git_root,
    );

    if (branch_flags.dry_run) {
      log_info(`Dry run: ${plan.git_command}`);
    } else {
      try {
        execFileSync("git", plan.git_argv.slice(1), {
          stdio: ["inherit", 2, 2],
        });
        this.#finish_checkout(plan);
      } catch {
        log_error(this.#checkout_error(plan));
        process.exit(1);
      }
    }
    hooks.run_post();
  }

  async run_json(
    git_options: string[],
  ): Promise<OperationResult<BranchResult>> {
    const branch = build_branch(this.branch_state, this.config);
    const validation_error = validate_branch_name(branch);
    if (validation_error) return { error: validation_error };

    const hooks = new BranchHooks(this.config, this.branch_state, "ignore");
    try {
      hooks.run_pre();
    } catch (error) {
      return { error: `Pre-hook failed: ${error_message(error)}` };
    }

    const git_cwd = process.cwd();
    const existing = await run_git(
      this.#verify_branch_args(branch, git_options),
      git_cwd,
    );
    if (existing.status !== 0 && existing.status !== 1) {
      git_result_output(existing);
      return {
        error: `Failed to check if branch '${branch}' exists: ${git_status_message(existing)}`,
      };
    }
    const create_branch = existing.status === 1;
    if (!create_branch) this.#warn_existing_branch(branch);

    const plan = this.#plan_checkout(
      branch,
      git_options,
      create_branch,
      git_cwd,
    );
    const result: CheckoutPlan &
      Pick<BranchResult, "git_cwd" | "created" | "worktree_created"> = {
      ...plan,
      worktree_path:
        plan.worktree_path === null
          ? null
          : resolve(git_cwd, plan.worktree_path),
      git_cwd,
      created: false,
      worktree_created: false,
    };

    if (branch_flags.dry_run) {
      log_info(`Dry run: ${plan.git_command}`);
    } else {
      const worktree_path = result.worktree_path;
      const had_worktree =
        worktree_path === null
          ? false
          : await worktree_exists(git_options, git_cwd, worktree_path);
      try {
        const output = await run_git(plan.git_argv.slice(1), git_cwd);
        Object.assign(result, git_result_output(output));
        if (output.status !== 0) {
          // Git's post-checkout hook may fail after checkout has already changed refs or added a worktree.
          if (create_branch) {
            const probe = await run_git(
              this.#verify_branch_args(branch, git_options),
              git_cwd,
            ).catch(() => null);
            result.created =
              probe?.status === 0 ? true : probe?.status === 1 ? false : null;
          }
          if (worktree_path !== null && had_worktree !== true) {
            const present = await worktree_exists(
              git_options,
              git_cwd,
              worktree_path,
            );
            result.worktree_created =
              present === false || had_worktree === false ? present : null;
          }
          return {
            result,
            error: `${this.#checkout_error(result)}: ${git_status_message(output)}`,
          };
        }
      } catch (error) {
        return {
          result,
          error: `${this.#checkout_error(plan)}: ${error_message(error)}`,
        };
      }
      result.created = create_branch;
      result.worktree_created = this.#is_worktree;
      try {
        this.#finish_checkout(result);
      } catch (error) {
        return {
          result,
          error: `Checkout succeeded but could not enter the worktree: ${error_message(error)}`,
        };
      }
    }

    try {
      hooks.run_post();
    } catch (error) {
      return { result, error: `Post-hook failed: ${error_message(error)}` };
    }
    return { result };
  }

  get #is_worktree(): boolean {
    return this.branch_state.checkout === "worktree";
  }

  #plan_checkout(
    branch: string,
    git_options: string[],
    create_branch: boolean,
    git_root: string,
  ): CheckoutPlan {
    const worktree_path = this.#is_worktree
      ? build_worktree_path(this.branch_state, this.config, git_root)
      : null;
    const args =
      worktree_path === null
        ? ["checkout", ...(create_branch ? ["-b"] : []), branch]
        : create_branch
          ? ["worktree", "add", "-b", branch, worktree_path]
          : ["worktree", "add", worktree_path, branch];
    const git_argv = ["git", ...git_options, ...args];
    return {
      branch,
      checkout: this.branch_state.checkout,
      worktree_path,
      would_create_branch: create_branch,
      git_argv,
      git_command: git_argv.join(" "),
    };
  }

  #finish_checkout({
    branch,
    worktree_path,
    would_create_branch,
  }: CheckoutPlan): void {
    if (worktree_path === null) {
      log_info(
        `Switched to ${would_create_branch ? "a new branch" : "branch"} '${color.bgGreen(" " + color.black(branch) + " ")}'`,
      );
      return;
    }
    log_info(
      `Created a new worktree ${color.bgGreen(" " + color.black(worktree_path) + " ")}, checked out branch ${color.bgGreen(" " + color.black(branch) + " ")}`,
    );
    log_info(
      color.bgMagenta(color.black(` cd ${worktree_path} `)) +
        " to navigate to your new worktree",
    );
    chdir(worktree_path);
  }

  #checkout_error({ branch, worktree_path }: CheckoutPlan): string {
    return worktree_path === null
      ? `Failed to checkout branch '${branch}'`
      : `Failed to create worktree '${worktree_path}'`;
  }

  #verify_branch_args(branch: string, git_options: string[]): string[] {
    return [
      ...git_options,
      "show-ref",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ];
  }

  // The human path keeps its existing fallback behavior on lookup errors.
  #check_existing_branch(branch: string): boolean {
    try {
      execFileSync(
        "git",
        this.#verify_branch_args(branch, branch_flags.git_options),
        { encoding: "utf-8" },
      );
      this.#warn_existing_branch(branch);
      return false;
    } catch {
      return true;
    }
  }

  #warn_existing_branch(branch: string): void {
    log_warning(
      color.yellow(`${branch} already exists! Checking out existing branch.`),
    );
  }
}

async function worktree_exists(
  git_options: string[],
  cwd: string,
  path: string,
): Promise<boolean | null> {
  const output = await run_git(
    [...git_options, "worktree", "list", "--porcelain", "-z"],
    cwd,
  ).catch(() => null);
  if (!output || output.status !== 0 || output.stdout_truncated) return null;
  let target = path;
  try {
    target = realpathSync(path);
  } catch {
    // Missing or pruned worktrees can still be present in the Git registry.
  }
  const prefix = "worktree ";
  return output.stdout
    .split("\0")
    .some(
      (entry) =>
        entry.startsWith(prefix) &&
        [path, target].includes(resolve(entry.slice(prefix.length))),
    );
}
