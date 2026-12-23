import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Cause, Effect, Exit, Layer } from "effect";
import { action_error, error_message } from "../errors";
import { log_error } from "../log";
import type { Invocation } from "../model";
import { Commands } from "../services/commands";
import { Files } from "../services/files";
import { GitHub } from "../services/github";
import { PrInput } from "../services/pr-input";
import { file_prompt_cache, PromptCache } from "../services/prompt-cache";
import { Terminal } from "../services/terminal";
import { flush_output, type CliOutput } from "./output";

type Services = Commands | Files | Terminal | PromptCache | GitHub | PrInput;

/** The only production Effect runner and owner of stdout/process exit status. */
export async function run_cli<E>(
  entry_url: string,
  make_program: (
    invocation: Invocation,
  ) => Effect.Effect<CliOutput, E, Services>,
) {
  const home = homedir();
  const invocation: Invocation = {
    cwd: Effect.try({
      try: () => process.cwd(),
      catch: (error) =>
        action_error(
          `Could not determine the working directory: ${error_message(error)}`,
        ),
    }),
    home,
    package_json: fileURLToPath(new URL("../package.json", entry_url)),
  };
  const cache_root = process.env.XDG_CONFIG_HOME ?? join(home, ".config");
  const services = Layer.mergeAll(
    Commands.layer,
    Files.layer,
    Terminal.layer,
    GitHub.layer,
    PrInput.layer,
    file_prompt_cache(() =>
      resolve(cache_root, "configstore", "better-commits.json"),
    ),
  );

  const abort = new AbortController();
  let interrupt_code: number | undefined;
  const interrupt = (code: number) => {
    interrupt_code ??= code;
    abort.abort();
  };
  const sigint = () => interrupt(130);
  const sigterm = () => interrupt(143);
  process.on("SIGINT", sigint);
  process.on("SIGTERM", sigterm);
  // The write callbacks below report output failures. Keep an early closed
  // consumer (EPIPE) from throwing a second, unhandled stream error event.
  process.stdout.on("error", ignore_stream_error);
  process.stderr.on("error", ignore_stream_error);
  try {
    const exit = await Effect.runPromiseExit(
      make_program(invocation).pipe(Effect.provide(services)),
      { signal: abort.signal },
    );
    const output = Exit.isSuccess(exit)
      ? exit.value
      : failure_output(exit.cause);
    const exit_code = await flush_output(
      output,
      process.stdout,
      process.stderr,
    );
    process.exitCode = interrupt_code ?? exit_code;
  } finally {
    process.off("SIGINT", sigint);
    process.off("SIGTERM", sigterm);
    process.stdout.off("error", ignore_stream_error);
    process.stderr.off("error", ignore_stream_error);
  }
}

function ignore_stream_error(): void {}

function failure_output<E>(cause: Cause.Cause<E>): CliOutput {
  if (!Cause.hasInterruptsOnly(cause))
    log_error(error_message(Cause.squash(cause)));
  return { exit_code: 1 };
}
