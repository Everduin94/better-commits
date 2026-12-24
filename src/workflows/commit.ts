import { Effect } from "effect";
import color from "picocolors";
import { parse, safeParse } from "valibot";
import { action_error } from "../errors";
import {
  ensure_staged_changes,
  git_result_output,
  git_status_message,
  optional_current_branch,
  relay_git_stderr,
} from "../git";
import type { CommitData, ConfigData, RepoContext, RunMode } from "../model";
import { prompt_commit_fields } from "../prompts/commit-fields";
import { Commands } from "../services/commands";
import { PromptCache } from "../services/prompt-cache";
import { Cancelled, Terminal } from "../services/terminal";
import { build_commit_string } from "../utils/build-commit-string";
import { infer_not_interactive } from "../utils/infer";
import type { CommitResult } from "../utils/json-payload";
import { dry_run_message } from "../utils/messages";
import { create_strict_commit_state } from "../utils/no-interactive-validation";
import { render_commit_preview } from "../utils/preview/render";
import { preview_style } from "../utils/preview/style";
import { CommitState } from "../valibot-state";
import { with_result, type ActionOutcome } from "./outcome";

export const run_commit = Effect.fnUntraced(function* (
  config: ConfigData,
  input: Partial<CommitData>,
  repo: RepoContext,
  mode: RunMode,
) {
  let state = parse(CommitState, input);
  if (!mode.interactive) {
    const inference = infer_not_interactive(
      config,
      yield* optional_current_branch(repo),
    );
    state = {
      ...state,
      type: state.type || inference.type,
      scope: state.scope || inference.scope,
      ticket: state.ticket || inference.ticket,
    };
  }

  const outcome = yield* resolve_and_commit(config, state, repo, mode).pipe(
    Effect.catchTag("ActionError", (error) =>
      Effect.succeed<ActionOutcome<CommitResult>>({ error }),
    ),
  );
  return { ...outcome, state };
});

const resolve_and_commit = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
  repo: RepoContext,
  mode: RunMode,
) {
  if (mode.interactive) {
    yield* prompt_commit_fields(config, state, repo);
  } else {
    const parsed = safeParse(create_strict_commit_state(config), state);
    if (!parsed.success)
      return yield* action_error(
        `Invalid commit input: ${parsed.issues[0].message}`,
        0,
      );
    yield* ensure_staged_changes(repo);
  }
  return yield* commit(config, state, repo, mode);
});

const commit = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
  repo: RepoContext,
  mode: RunMode,
) {
  const terminal = yield* Terminal;
  const editor = mode.interactive && config.confirm_with_editor;
  if (!editor) {
    if (config.print_commit_output) {
      yield* terminal.note(
        build_commit_string({
          commit_state: state,
          config,
          style: preview_style(color),
          include_trailer: true,
        }),
        "Commit Preview",
      );
    }
    if (mode.interactive && config.confirm_commit) {
      const proceed = yield* terminal.confirm(
        run_message(mode, "Confirm Commit?"),
      );
      if (!proceed) {
        yield* terminal.log("info", "Exiting without commit");
        return yield* new Cancelled();
      }
    }
    if (!mode.json)
      yield* terminal.log("info", run_message(mode, "Committing changes..."));
  }

  const plan = plan_commit(config, state, repo, mode, editor);
  return yield* with_result(
    plan.result,
    apply_commit(config, repo, mode, plan),
  );
});

function plan_commit(
  config: ConfigData,
  state: CommitData,
  repo: RepoContext,
  mode: RunMode,
  editor: boolean,
) {
  const message = build_commit_string({ commit_state: state, config });
  const args = ["commit", "-m", message];
  // Display only: preserve v1's legacy spelling. The runner only uses argv.
  const display_message = build_commit_string({
    commit_state: state,
    config,
    escape_quotes: true,
  });
  const command = [
    `${["git", ...repo.git_options, "commit"].join(" ")} -m "${display_message}"`,
  ];
  if (state.trailer) {
    args.push(`--trailer=${state.trailer}`);
    command.push(`--trailer="${state.trailer}"`);
  }
  if (mode.dry_run) {
    const dry_run = ["--dry-run", "--porcelain", "--untracked-files=no"];
    args.push(...dry_run);
    command.push(...dry_run);
  }
  if (editor) {
    args.push("--edit");
    command.push("--edit");
  }
  const result: Partial<CommitResult> = {
    planned_message: build_commit_string({
      commit_state: state,
      config,
      include_trailer: true,
    }),
    preview: mode.json ? render_commit_preview({ state, config }) : null,
    git_command: command.join(" "),
    git_argv: ["git", ...repo.git_options, ...args],
    git_cwd: repo.cwd,
    committed: false,
  };
  return { args, result, editor };
}

const apply_commit = Effect.fnUntraced(function* (
  config: ConfigData,
  repo: RepoContext,
  mode: RunMode,
  { args, result, editor }: ReturnType<typeof plan_commit>,
) {
  const commands = yield* Commands;
  const terminal = yield* Terminal;
  const io = mode.json || (mode.dry_run && !editor) ? "capture" : "terminal";
  const shell = mode.json ? undefined : config.overrides.shell;
  const failure_prefix = mode.json
    ? "Commit failed"
    : "Something went wrong when committing";
  const exit_code = editor ? 1 : 0;
  const output = yield* commands
    .git(repo, args, io, shell)
    .pipe(
      Effect.mapError((error) =>
        action_error(`${failure_prefix}: ${error.message}`, exit_code),
      ),
    );
  Object.assign(result, git_result_output(output));
  if (mode.json || output.status !== 0) yield* relay_git_stderr(output);
  if (output.status !== 0)
    return yield* action_error(
      `${failure_prefix}: ${git_status_message(output)}`,
      exit_code,
    );

  result.committed = !mode.dry_run;
  if (mode.json) {
    yield* read_result(repo, result);
    if (result.committed) yield* terminal.log("success", "Commit Complete");
  } else if (!editor) {
    yield* terminal.log("success", "Commit Complete");
    if (config.cache_last_value)
      yield* reset_cache().pipe(
        Effect.mapError((error) =>
          action_error(`Could not reset prompt cache: ${error.message}`),
        ),
      );
  }
});

const read_result = Effect.fnUntraced(function* (
  repo: RepoContext,
  result: Partial<CommitResult>,
) {
  const commands = yield* Commands;
  if (result.committed) {
    const metadata = yield* commands
      .git(repo, [
        "show",
        "--no-patch",
        "--no-show-signature",
        "--format=format:%H%x00%B",
        "HEAD",
        "--",
      ])
      .pipe(
        Effect.mapError((error) =>
          action_error(
            `Commit succeeded but could not read its result: ${error.message}`,
          ),
        ),
      );
    const separator = metadata.stdout.indexOf("\0");
    if (metadata.status !== 0 || separator < 1) {
      yield* relay_git_stderr(metadata);
      return yield* action_error(
        "Commit succeeded but Git did not return its metadata",
      );
    }
    result.sha = metadata.stdout.slice(0, separator);
    if (metadata.stdout_truncated)
      return yield* action_error(
        "Commit succeeded but its message exceeded the capture limit",
      );
    result.message = metadata.stdout.slice(separator + 1).replace(/\n+$/, "");
  }

  const branch = yield* commands.git(repo, ["branch", "--show-current"]).pipe(
    Effect.mapError((error) => {
      const context = result.committed
        ? "Commit succeeded but could not read its result"
        : "Commit failed";
      return action_error(`${context}: ${error.message}`);
    }),
  );
  if (branch.status !== 0) {
    yield* relay_git_stderr(branch);
    return yield* action_error(
      `Failed to read the current branch: ${git_status_message(branch)}`,
    );
  }
  result.branch = branch.stdout.trim() || null;
});

const reset_cache = Effect.fnUntraced(function* () {
  const cache = yield* PromptCache;
  const user = yield* cache.get("username");
  yield* cache.clear;
  if (user) yield* cache.set("username", user);
});

function run_message(mode: RunMode, message: string): string {
  return mode.dry_run ? dry_run_message(message) : message;
}
