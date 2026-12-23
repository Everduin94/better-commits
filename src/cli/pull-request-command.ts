import { Effect } from "effect";
import { error_message } from "../errors";
import type { Invocation } from "../model";
import { pr_error, type PullRequestError } from "../pull-request-error";
import { Terminal } from "../services/terminal";
import { PR_HELP } from "../utils/pr/help";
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
          .log("error", error.message)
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
  if (!dry_run)
    return yield* fail(
      pr_error(
        "INVALID_ARGUMENT",
        "Creating a pull request isn't available yet. Use --dry-run.",
      ),
    );

  return yield* Effect.gen(function* () {
    const cwd = yield* invocation.cwd;
    const { repo, config } = yield* read_setup(
      { cwd, git_options: [], local_only: true },
      invocation.home,
      true,
    );
    const { state, result } = yield* run_pull_request(repo, config, options, {
      json,
      interactive: false,
      dry_run,
    });
    if (!json) return { exit_code: 0 };
    return {
      exit_code: 0,
      stdout: build_pr_payload(version, dry_run, state, result),
    };
  }).pipe(
    Effect.catchTags({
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
