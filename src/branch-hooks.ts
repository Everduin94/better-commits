import { Effect, Result } from "effect";
import { action_error } from "./errors";
import type { BranchData, ConfigData, RunMode } from "./model";
import { Commands } from "./services/commands";
import { Terminal } from "./services/terminal";
import { branch_hook, render_hook_command } from "./utils/render-hook-command";

export const run_branch_hooks = Effect.fnUntraced(function* (
  phase: "pre" | "post",
  config: ConfigData,
  state: BranchData,
  cwd: string,
  mode: RunMode,
) {
  const terminal = yield* Terminal;
  const commands = yield* Commands;
  const templates = config[`${state.checkout}_${phase}_commands`];
  for (const template of templates) {
    const display = render_hook_command(template, state);
    if (mode.dry_run) {
      yield* terminal.log("info", `Dry run: ${display}`);
      continue;
    }
    const result = yield* Effect.result(
      commands.hook(
        cwd,
        branch_hook(template, state),
        mode.json ? "ignore" : "inherit",
        config.overrides.shell,
      ),
    );
    let error: string;
    if (Result.isFailure(result)) {
      error = result.failure.message;
    } else {
      const { status, signal } = result.success;
      if (status === 0) continue;
      error = signal
        ? `Command was terminated by ${signal}`
        : `Command exited with status ${status}`;
    }
    const detail = `Something went wrong when executing ${phase}-commands: ${display}\n${error}`;
    if (!mode.json) return yield* action_error(detail);
    yield* terminal.log("error", detail);
    return yield* action_error(
      `${phase === "pre" ? "Pre" : "Post"}-hook failed: ${error}`,
    );
  }
});
