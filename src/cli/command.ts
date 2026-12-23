import { Effect, Predicate } from "effect";
import { error_message, type ActionError } from "../errors";
import { invocation_repo, optional_current_branch } from "../git";
import type {
  ConfigData,
  ConfigSource,
  Invocation,
  RepoContext,
  RunMode,
} from "../model";
import type { Commands } from "../services/commands";
import { Files } from "../services/files";
import type { PromptCache } from "../services/prompt-cache";
import {
  Terminal,
  type Cancelled,
  type PromptError,
} from "../services/terminal";
import type { Handoff } from "../utils/handoff";
import type { JsonPayload } from "../utils/json-payload";
import type { CommandOutcome } from "../workflows/outcome";
import { load_setup } from "../workflows/setup";
import type { CommandFlags } from "./options";
import type { CliOutput } from "./output";

type PayloadInput<State, Output> = {
  version: string;
  dry_run: boolean;
  state?: State;
  result?: Partial<Output>;
  error?: string;
  handoff?: Handoff;
};

type Command<State, Output, Payload extends JsonPayload> = {
  name: string;
  help(
    config: ConfigData,
    source: ConfigSource,
    version: string,
    branch: string,
  ): string;
  payload(input: PayloadInput<State, Output>): Payload;
  run(
    config: ConfigData,
    state: Partial<State>,
    repo: RepoContext,
    mode: RunMode,
  ): Effect.Effect<
    CommandOutcome<State, Output>,
    ActionError | Cancelled | PromptError,
    Commands | Files | Terminal | PromptCache
  >;
  /** The next command's flags after a successful JSON run. Never fails. */
  handoff?(
    payload: Payload,
    repo: RepoContext,
    home: string,
  ): Effect.Effect<Handoff, never, Commands | Files | Terminal>;
};

export const command_program = Effect.fnUntraced(function* <
  State,
  Output,
  Payload extends JsonPayload,
>(
  invocation: Invocation,
  flags: CommandFlags,
  input: Partial<State>,
  command: Command<State, Output, Payload>,
): Effect.fn.Return<
  CliOutput,
  never,
  Commands | Files | Terminal | PromptCache
> {
  const version = yield* read_version(invocation.package_json);
  const json =
    flags.json && (!flags.help || flags.version || flags.interactive_requested);
  const terminal = yield* Terminal;
  const metadata = { version, dry_run: flags.dry_run };
  const report_failure = (message: string, exit_code = 1) =>
    json
      ? Effect.succeed(
          json_output(command.payload({ ...metadata, error: message })),
        )
      : terminal.log("error", message).pipe(Effect.as({ exit_code }));

  if (json && flags.interactive_requested) {
    return json_output(
      command.payload({
        ...metadata,
        error: "--json implies --no-interactive. Drop --interactive.",
      }),
    );
  }
  if (flags.version) {
    if (json) return json_output(command.payload(metadata));
    yield* terminal.log("step", `Better Commits v${version}`);
    return { exit_code: 0 };
  }

  return yield* Effect.gen(function* () {
    const initial = invocation_repo(yield* invocation.cwd, flags.git_options);
    const { config, config_source, repo } = yield* load_setup(
      command.name,
      initial,
      invocation.home,
      !flags.help,
    );
    if (flags.help) {
      const branch = yield* optional_current_branch(repo);
      return {
        exit_code: 0,
        stdout: command.help(config, config_source, version, branch) + "\n",
      };
    }

    const mode = {
      json,
      interactive: flags.interactive,
      dry_run: flags.dry_run,
    };
    const { state, result, error } = yield* command.run(
      config,
      input,
      repo,
      mode,
    );
    if (json) {
      const outcome = { ...metadata, state, result, error: error?.message };
      const payload = command.payload(outcome);
      // A dry run plans an object that doesn't exist yet: no handoff.
      if (!command.handoff || !payload.ok || payload.dry_run)
        return json_output(payload);
      const handoff = yield* command.handoff(payload, repo, invocation.home);
      return json_output(command.payload({ ...outcome, handoff }));
    }
    if (!error) return { exit_code: 0 };
    return yield* report_failure(error.message, error.human_exit_code);
  }).pipe(
    Effect.catchTags({
      Cancelled: () => Effect.succeed({ exit_code: 0 }),
      ConfigError: (error) => report_failure(error.message, 0),
      FileError: (error) => report_failure(error.message),
      PromptError: (error) => report_failure(error.message),
      ActionError: (error) =>
        report_failure(error.message, error.human_exit_code),
    }),
    Effect.catchDefect((defect) => report_failure(error_message(defect))),
  );
});

function json_output(payload: JsonPayload): CliOutput {
  return { exit_code: payload.ok ? 0 : 1, stdout: payload };
}

export const read_version = Effect.fnUntraced(function* (path: string) {
  const files = yield* Files;
  const text = yield* files
    .read_text(path)
    .pipe(Effect.catchTag("FileError", () => Effect.succeed("")));
  return parse_version(text);
});

function parse_version(text: string): string {
  try {
    const input: unknown = JSON.parse(text);
    if (
      Predicate.hasProperty(input, "version") &&
      typeof input.version === "string"
    )
      return input.version;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return "unknown";
}
