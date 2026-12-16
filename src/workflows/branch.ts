import { resolve } from "node:path";
import { Effect } from "effect";
import color from "picocolors";
import { safeParse } from "valibot";
import { run_branch_hooks } from "../branch-hooks";
import { action_error } from "../errors";
import {
  anchor_path,
  git_result_output,
  git_status_message,
  relay_git_stderr,
} from "../git";
import type { BranchData, ConfigData, RepoContext, RunMode } from "../model";
import { prompt_branch_fields } from "../prompts/branch-fields";
import { Commands } from "../services/commands";
import { Files } from "../services/files";
import { Terminal } from "../services/terminal";
import { build_branch, build_worktree_path } from "../utils/build-branch";
import type { BranchResult } from "../utils/json-payload";
import { create_strict_branch_state } from "../utils/no-interactive-validation";
import { BranchState } from "../valibot-state";
import { with_result, type ActionOutcome } from "./outcome";

export const run_branch = Effect.fnUntraced(function* (
  config: ConfigData,
  input: Partial<BranchData>,
  repo: RepoContext,
  mode: RunMode,
) {
  const parsed = safeParse(BranchState, input);
  if (!parsed.success) return yield* action_error(parsed.issues[0].message);
  const state = parsed.output;
  const outcome = yield* resolve_and_checkout(config, state, repo, mode).pipe(
    Effect.catchTag("ActionError", (error) =>
      Effect.succeed<ActionOutcome<BranchResult>>({ error }),
    ),
  );
  return { ...outcome, state };
});

const resolve_and_checkout = Effect.fnUntraced(function* (
  config: ConfigData,
  state: BranchData,
  repo: RepoContext,
  mode: RunMode,
) {
  if (mode.interactive) {
    yield* prompt_branch_fields(config, state);
  } else {
    const parsed = safeParse(create_strict_branch_state(config), state);
    if (!parsed.success)
      return yield* action_error(
        `Invalid branch input: ${parsed.issues[0].message}`,
      );
  }
  return yield* checkout(config, state, repo, mode);
});

export const validate_branch_name = Effect.fnUntraced(function* (
  repo: RepoContext,
  branch: string,
) {
  const commands = yield* Commands;
  const checked = yield* commands
    .git(repo, ["check-ref-format", "--branch", branch])
    .pipe(
      Effect.mapError((error) =>
        action_error(`${error.message} [git-check-ref-format]`),
      ),
    );
  if (branch && checked.status === 0 && checked.stdout.trim() === branch)
    return;
  const error =
    checked.stderr.trim().replace(/^fatal:\s*/, "") ||
    `'${branch}' is not a valid branch name`;
  return yield* action_error(`${error} [git-check-ref-format]`);
});

const checkout = Effect.fnUntraced(function* (
  config: ConfigData,
  state: BranchData,
  repo: RepoContext,
  mode: RunMode,
) {
  const terminal = yield* Terminal;
  const branch = build_branch(state, config);
  yield* validate_branch_name(repo, branch);

  // A pre-hook may itself change refs, so probe existence only after it settles.
  yield* run_branch_hooks("pre", config, state, repo.cwd, mode);
  const create_branch = !(yield* branch_exists(repo, branch));
  if (!create_branch) {
    yield* terminal.log(
      "warn",
      color.yellow(`${branch} already exists! Checking out existing branch.`),
    );
  }

  const plan = plan_checkout(config, state, repo, branch, create_branch);
  return yield* with_result(
    plan.result,
    apply_checkout(config, state, repo, mode, plan),
  );
});

function plan_checkout(
  config: ConfigData,
  state: BranchData,
  repo: RepoContext,
  branch: string,
  create_branch: boolean,
) {
  const path =
    state.checkout === "worktree"
      ? build_worktree_path(state, config, repo.cwd)
      : null;
  const args = checkout_args(branch, path, create_branch);
  const git_argv = ["git", ...repo.git_options, ...args];
  const result: CheckoutResult = {
    branch,
    checkout: state.checkout,
    would_create_branch: create_branch,
    worktree_path: path === null ? null : resolve(repo.cwd, path),
    git_argv,
    git_command: git_argv.join(" "),
    git_cwd: repo.cwd,
    created: false,
    worktree_created: false,
  };
  return { args, display_path: path, result };
}

type CheckoutResult = Omit<
  BranchResult,
  keyof ReturnType<typeof git_result_output>
> &
  Partial<ReturnType<typeof git_result_output>>;

function checkout_args(
  branch: string,
  path: string | null,
  create: boolean,
): string[] {
  if (path === null)
    return create ? ["checkout", "-b", branch] : ["checkout", branch];
  const args = ["worktree", "add"];
  if (create) args.push("-b", branch);
  if (path.startsWith("-")) args.push("--");
  args.push(path);
  if (!create) args.push(branch);
  return args;
}

const apply_checkout = Effect.fnUntraced(function* (
  config: ConfigData,
  state: BranchData,
  repo: RepoContext,
  mode: RunMode,
  { args, display_path, result }: ReturnType<typeof plan_checkout>,
) {
  const terminal = yield* Terminal;
  if (mode.dry_run) {
    yield* terminal.log("info", `Dry run: ${result.git_command}`);
    yield* run_branch_hooks("post", config, state, repo.cwd, mode);
    return;
  }

  const commands = yield* Commands;
  // Do not collapse `..` for filesystem operations: when a preceding
  // component is a symlink, Git and the OS follow it before ascending.
  const path =
    display_path === null ? null : anchor_path(repo.cwd, display_path);
  const previous =
    mode.json && path !== null ? yield* registered_worktree(repo, path) : null;
  const shown_path = mode.json ? result.worktree_path : display_path;
  const failure =
    shown_path === null
      ? `Failed to checkout branch '${result.branch}'`
      : `Failed to create worktree '${shown_path}'`;
  const output = yield* commands
    .git(repo, args, mode.json ? "capture" : "terminal")
    .pipe(
      Effect.mapError((error) =>
        action_error(mode.json ? `${failure}: ${error.message}` : failure),
      ),
    );
  Object.assign(result, git_result_output(output));
  if (mode.json) yield* relay_git_stderr(output);
  if (output.status !== 0) {
    // A native post-checkout hook may fail after checkout has changed refs or
    // registered a worktree. Re-read state; never retry the checkout.
    if (mode.json && result.would_create_branch) {
      result.created = yield* branch_exists(repo, result.branch).pipe(
        Effect.catchTag("ActionError", () => Effect.succeed(null)),
      );
    }
    if (mode.json && path !== null && typeof previous !== "string") {
      const present = yield* registered_worktree(repo, path);
      if (typeof present === "string") {
        result.worktree_path = present;
        result.worktree_created = previous === false ? true : null;
      } else {
        result.worktree_created = present;
      }
    }
    return yield* action_error(
      mode.json ? `${failure}: ${git_status_message(output)}` : failure,
    );
  }

  result.created = result.would_create_branch;
  result.worktree_created = path !== null;
  const post_cwd = path === null ? repo.cwd : yield* worktree_cwd(path, result);
  yield* report_checkout(
    result.branch,
    mode.json ? result.worktree_path : display_path,
    result.created,
  );
  yield* run_branch_hooks("post", config, state, post_cwd, mode);
});

const worktree_cwd = Effect.fnUntraced(
  function* (path: string, result: CheckoutResult) {
    const files = yield* Files;
    const cwd = yield* files.realpath(path);
    result.worktree_path = cwd;
    yield* files.check_directory(cwd);
    return cwd;
  },
  Effect.mapError((error) =>
    action_error(
      `Checkout succeeded but could not enter the worktree: ${error.message}`,
    ),
  ),
);

const report_checkout = Effect.fnUntraced(function* (
  branch: string,
  path: string | null,
  created: boolean,
) {
  const terminal = yield* Terminal;
  const banner = color.bgGreen(" " + color.black(branch) + " ");
  if (path === null) {
    yield* terminal.log(
      "info",
      `Switched to ${created ? "a new branch" : "branch"} '${banner}'`,
    );
  } else {
    yield* terminal.log(
      "info",
      `Created a new worktree ${color.bgGreen(" " + color.black(path) + " ")}, checked out branch ${banner}`,
    );
    yield* terminal.log(
      "info",
      color.bgMagenta(color.black(` cd ${path} `)) +
        " to navigate to your new worktree",
    );
  }
});

const branch_exists = Effect.fnUntraced(function* (
  repo: RepoContext,
  branch: string,
) {
  const commands = yield* Commands;
  const message = `Failed to check if branch '${branch}' exists`;
  const output = yield* commands
    .git(repo, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`])
    .pipe(
      Effect.mapError((error) => action_error(`${message}: ${error.message}`)),
    );
  if (output.status === 0) return true;
  if (output.status === 1) return false;
  yield* relay_git_stderr(output);
  return yield* action_error(`${message}: ${git_status_message(output)}`);
});

// A path if registered, false if absent, or null if Git could not tell us.
const registered_worktree = Effect.fnUntraced(function* (
  repo: RepoContext,
  path: string,
) {
  const commands = yield* Commands;
  const output = yield* commands
    .git(repo, ["worktree", "list", "--porcelain", "-z"])
    .pipe(Effect.catchTag("CommandError", () => Effect.succeed(null)));
  if (
    !output ||
    output.status !== 0 ||
    output.stdout_truncated ||
    !output.stdout_valid_utf8
  )
    return null;
  const files = yield* Files;
  // Missing or pruned worktrees can still be present in the Git registry.
  const target = yield* files
    .realpath(path)
    .pipe(
      Effect.catchTag("FileError", () =>
        Effect.succeed(resolve(repo.cwd, path)),
      ),
    );
  const prefix = "worktree ";
  for (const entry of output.stdout.split("\0")) {
    if (!entry.startsWith(prefix)) continue;
    const registered = resolve(repo.cwd, entry.slice(prefix.length));
    if (registered === target) return registered;
  }
  return false;
});
