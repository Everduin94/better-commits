import { execFileSync } from "child_process";
import color from "picocolors";
import { chdir } from "process";
import { branch_flags } from "../branch-args";
import { BranchHooks } from "../branch-hooks";
import { get_git_root, get_package_version } from "../utils";
import { build_branch, build_worktree_path } from "../utils/build-branch";
import { validate_branch_name } from "../utils/validate-branch-name";
import { BranchRunnable } from "./branch-runnable";
import { emit_json, exit_with_json, is_json_mode } from "../json-output";
import { BranchResult, build_branch_payload } from "../utils/json-payload";
import { log_error, log_info, log_warning } from "../log";

export class BranchConfirmPrompt extends BranchRunnable {
  async run(): Promise<void> {
    const branch_name = this.#branch_name;
    const validation_error = validate_branch_name(branch_name);
    if (validation_error) {
      if (is_json_mode()) {
        exit_with_json(this.#payload({ error: validation_error }), 1);
      }
      log_error(validation_error);
      process.exit(1);
    }

    const hooks = new BranchHooks(this.config, this.branch_state);

    hooks.run_pre();
    this.#run_checkout(branch_name);
    hooks.run_post();
  }

  #payload(input: { error?: string; result?: Partial<BranchResult> }) {
    return build_branch_payload({
      version: get_package_version(),
      dry_run: branch_flags.dry_run,
      state: this.branch_state,
      result: input.result ?? null,
      error: input.error ?? null,
    });
  }

  get #is_worktree(): boolean {
    return this.branch_state.checkout === "worktree";
  }

  get #branch_name(): string {
    return build_branch(this.branch_state, this.config);
  }

  #run_checkout(branch_name: string): void {
    const branch_flag = this.#verify_branch_name(branch_name);

    if (!this.#is_worktree) {
      const args = [
        "checkout",
        ...(branch_flag ? [branch_flag] : []),
        branch_name,
      ];
      if (branch_flags.dry_run) {
        this.#log_dry_run_command(args);
        this.#emit_dry_run(
          args,
          branch_name,
          false,
          null,
          Boolean(branch_flag),
        );
        return;
      }

      try {
        const output = this.#exec_git(args);
        log_info(
          `Switched to a new branch '${color.bgGreen(
            " " + color.black(branch_name) + " ",
          )}'`,
        );
        this.#emit({
          branch: branch_name,
          checkout: "branch",
          worktree_path: null,
          created: Boolean(branch_flag),
          git_command: this.#git_command(args),
          output,
        });
      } catch (err) {
        if (is_json_mode()) {
          exit_with_json(
            this.#payload({
              error: `failed to checkout branch '${branch_name}': ${error_message(err)}`,
            }),
            1,
          );
        }
        log_error(`Failed to checkout branch '${branch_name}'`);
        process.exit(1);
      }

      return;
    }

    const worktree_name = build_worktree_path(
      this.branch_state,
      this.config,
      get_git_root(branch_flags.git_options),
    );
    const args = branch_flag
      ? ["worktree", "add", branch_flag, branch_name, worktree_name]
      : ["worktree", "add", worktree_name, branch_name];
    if (branch_flags.dry_run) {
      this.#log_dry_run_command(args);
      this.#emit_dry_run(
        args,
        branch_name,
        true,
        worktree_name,
        Boolean(branch_flag),
      );
      return;
    }

    try {
      const output = this.#exec_git(args);
      log_info(
        `Created a new worktree ${color.bgGreen(
          " " + color.black(worktree_name) + " ",
        )}, checked out branch ${color.bgGreen(
          " " + color.black(branch_name) + " ",
        )}`,
      );
      log_info(
        color.bgMagenta(color.black(` cd ${worktree_name} `)) +
          " to navigate to your new worktree",
      );
      chdir(worktree_name);
      this.#emit({
        branch: branch_name,
        checkout: "worktree",
        worktree_path: worktree_name,
        created: Boolean(branch_flag),
        git_command: this.#git_command(args),
        output,
      });
    } catch (err) {
      if (is_json_mode()) {
        exit_with_json(
          this.#payload({
            error: `failed to create worktree '${worktree_name}': ${error_message(err)}`,
          }),
          1,
        );
      }
      log_error(`Failed to create worktree '${worktree_name}'`);
      process.exit(1);
    }
  }

  #exec_git(args: string[]): string {
    /* git writes to our stderr, never to our stdout: `1` is the document. */
    const output = execFileSync("git", [...branch_flags.git_options, ...args], {
      stdio: is_json_mode() ? "pipe" : ["inherit", 2, 2],
    });
    return output ? output.toString().trim() : "";
  }

  #git_command(args: string[]): string {
    return ["git", ...branch_flags.git_options, ...args].join(" ");
  }

  #emit(result: Partial<BranchResult>): void {
    if (!is_json_mode()) return;
    emit_json(this.#payload({ result }));
  }

  #emit_dry_run(
    args: string[],
    branch_name: string,
    is_worktree: boolean,
    worktree_path: string | null,
    created: boolean,
  ): void {
    this.#emit({
      branch: branch_name,
      checkout: is_worktree ? "worktree" : "branch",
      worktree_path,
      created,
      git_command: this.#git_command(args),
    });
  }

  #log_dry_run_command(args: string[]): void {
    log_info(`Dry run: ${this.#git_command(args)}`);
  }

  #verify_branch_name(branch_name: string): string {
    try {
      execFileSync(
        "git",
        [
          ...branch_flags.git_options,
          "show-ref",
          "--verify",
          "--quiet",
          `refs/heads/${branch_name}`,
        ],
        { encoding: "utf-8" },
      );
      log_warning(
        color.yellow(
          `${branch_name} already exists! Checking out existing branch.`,
        ),
      );
      return "";
    } catch {
      return "-b";
    }
  }
}

function error_message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
