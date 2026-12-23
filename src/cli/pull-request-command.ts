import { Effect } from "effect";
import { error_message } from "../errors";
import type { Invocation } from "../model";
import { pr_error, type PullRequestError } from "../pull-request-error";
import { PrInput } from "../services/pr-input";
import { Terminal } from "../services/terminal";
import { parse_pr_input } from "../utils/pr/commit-input";
import { display_text, PR_HELP } from "../utils/pr/help";
import type { PrOptions } from "../utils/pr/options";
import { build_pr_payload } from "../utils/pr/output";
import { run_pull_request } from "../workflows/pull-request";
import { read_setup } from "../workflows/setup";
import { read_version } from "./command";
import type { CliOutput } from "./output";

export const pull_request_program = Effect.fnUntraced(function* (
  invocation: Invocation,
  options: PrOptions,
) {
  const { flags } = options;
  const json = flags.has("json");
  const dry_run = flags.has("dry-run");
  const terminal = yield* Terminal;
  const version = yield* read_version(invocation.package_json);
  const fail = (error: PullRequestError) =>
    json
      ? Effect.succeed<CliOutput>({
          exit_code: 1,
          stdout: build_pr_payload(version, dry_run, null, null, error),
        })
      : terminal
          .log("error", display_text(error.message))
          .pipe(Effect.as<CliOutput>({ exit_code: 1 }));
  if (options.error)
    return yield* fail(pr_error("INVALID_ARGUMENT", options.error));
  if (flags.has("version")) {
    if (json)
      return { exit_code: 0, stdout: build_pr_payload(version, dry_run) };
    yield* terminal.log("step", `Better Commits v${version}`);
    return { exit_code: 0 };
  }
  if (flags.has("help")) return { exit_code: 0, stdout: PR_HELP };
  const scripted = json || flags.has("no-interactive");
  const describe = flags.has("describe");
  const interactive = !scripted && !describe && (yield* terminal.can_prompt);
  if (
    !interactive &&
    !scripted &&
    !describe &&
    (!dry_run || flags.has("interactive"))
  )
    return yield* fail(
      pr_error(
        "INVALID_ARGUMENT",
        "Interactive mode needs a terminal. Use --json --dry-run to preview, or --json to create.",
      ),
    );

  return yield* Effect.gen(function* () {
    const stdin = yield* PrInput;
    const text = describe || flags.has("no-stdin") ? null : yield* stdin.read;
    const empty = text !== null && !text.trim();
    if (empty && !dry_run)
      return yield* pr_error(
        "INPUT_INVALID",
        "Stdin is empty. Use --no-stdin for an ad hoc pull request.",
      );
    const parsed =
      text !== null && !empty ? parse_pr_input(text, dry_run) : null;
    if (parsed && "error" in parsed)
      return yield* pr_error("INPUT_INVALID", parsed.error);
    const warnings = empty
      ? [
          "Stdin is empty; planning an ad hoc pull request. Use --no-stdin to skip reading it.",
        ]
      : [];
    const cwd = yield* invocation.cwd;
    const { repo, config } = yield* read_setup(
      { cwd, git_options: [], local_only: true },
      invocation.home,
      true,
    );
    if (interactive) yield* terminal.banner(" better-pull-request ");
    const outcome = yield* run_pull_request(
      repo,
      config,
      options,
      { json, interactive, dry_run },
      parsed?.input,
      warnings,
    );
    if (json)
      return {
        exit_code: outcome.error ? 1 : 0,
        stdout: build_pr_payload(
          version,
          dry_run,
          outcome.state,
          outcome.result,
          outcome.error,
        ),
      };
    if (outcome.error) return yield* fail(outcome.error);
    return { exit_code: 0 };
  }).pipe(
    Effect.catchTags({
      Cancelled: () => Effect.succeed<CliOutput>({ exit_code: 0 }),
      PromptError: (error) => fail(pr_error("PROMPT_ERROR", error.message)),
      ActionError: (error) => fail(pr_error("GIT_ERROR", error.message)),
      ConfigError: (error) => fail(pr_error("CONFIG_INVALID", error.message)),
      FileError: (error) => fail(pr_error("CONFIG_INVALID", error.message)),
      PullRequestError: fail,
    }),
    Effect.catchDefect((defect) =>
      fail(pr_error("INTERNAL_ERROR", error_message(defect))),
    ),
  );
});
