import { isUtf8 } from "node:buffer";
import { spawn, type ChildProcess } from "node:child_process";
import { basename } from "node:path";
import type { Readable } from "node:stream";
import { setTimeout } from "node:timers/promises";
import { Context, Effect, Exit, Layer, Result, Schema } from "effect";
import { error_message } from "../errors";
import type { RepoContext } from "../model";
import {
  bind_hook_values,
  type HookTemplate,
} from "../utils/render-hook-command";
import { has_errno } from "./files";

const CAPTURE_LIMIT = 1024 * 1024;
const TERM_GRACE_MS = 200;
const REAP_GRACE_MS = 200;

export type CommandOutput = {
  status: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  stdout_truncated: boolean;
  stderr_truncated: boolean;
  stdout_valid_utf8: boolean;
};

type GitIO = "capture" | "terminal";

export class CommandError extends Schema.TaggedError<
  CommandError,
  { readonly brand: unique symbol }
>()("CommandError", {
  message: Schema.String,
}) {}

export class Commands extends Context.Service<
  Commands,
  {
    git(
      repo: RepoContext,
      args: readonly string[],
      io?: GitIO,
      shell?: string,
    ): Effect.Effect<CommandOutput, CommandError>;
    hook(
      cwd: string,
      hook: HookTemplate,
      stdin: "inherit" | "ignore",
      shell?: string,
    ): Effect.Effect<CommandOutput, CommandError>;
  }
>()("better-commits/services/Commands") {
  static readonly layer = Layer.succeed(Commands, {
    git(repo, args, io = "capture", shell) {
      const argv = [...repo.git_options, ...args];
      const stdio: ProcessOptions["stdio"] =
        io === "terminal" ? ["inherit", 2, 2] : ["ignore", "pipe", "pipe"];
      // A configured human commit shell sees a fixed program, never a
      // commit message or Git option interpolated into shell source.
      if (shell && !is_native_windows_shell(shell)) {
        return run_process(shell, git_shell_args(shell, argv), {
          cwd: repo.cwd,
          stdio,
        });
      }
      return run_process("git", argv, {
        cwd: repo.cwd,
        stdio,
        env: repo.local_only
          ? { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "" }
          : undefined,
      });
    },
    hook(cwd, hook, stdin, shell) {
      return Effect.suspend(() => run_hook(cwd, hook, stdin, shell));
    },
  });
}

function git_shell_args(shell: string, argv: readonly string[]): string[] {
  if (/^(?:csh|tcsh)(?:\.exe)?$/i.test(basename(shell))) {
    // The sentinel stops csh from reading any leading Git options as its own.
    return ["-c", "shift argv; exec git $argv:q", "better-commits", ...argv];
  }
  if (/(?:^|[\\/])fish(?:\.exe)?$/i.test(shell))
    return ["-c", "exec git $argv", "--", ...argv];
  return ["-c", 'exec git "$@"', "better-commits", ...argv];
}

function is_native_windows_shell(shell: string): boolean {
  // Native Windows shells do not implement POSIX positional forwarding. A
  // direct Git invocation is safe on Windows and does not need shell quoting.
  return /(?:^|[\\/])(?:cmd|powershell|pwsh)(?:\.exe)?$/i.test(shell);
}

function run_hook(
  cwd: string,
  hook: HookTemplate,
  stdin: "inherit" | "ignore",
  shell?: string,
) {
  // Only a trusted configured template can supply shell syntax. Token values
  // are expanded as data, never concatenated into the source text.
  const selected =
    shell ||
    (process.platform === "win32"
      ? process.env.ComSpec || "cmd.exe"
      : "/bin/sh");
  const cmd =
    process.platform === "win32" && /(?:^|[\\/])cmd(?:\.exe)?$/i.test(selected);
  const { script, env } = bind_hook_values(hook, hook_reference(selected, cmd));
  const stdio: ProcessOptions["stdio"] = [stdin, 2, 2];
  const options = { cwd, stdio, env: { ...process.env, ...env } };
  if (cmd && Object.keys(env).length) {
    // Delayed expansion occurs after cmd has parsed control operators. Use
    // Node's usual cmd.exe argument layout with delayed expansion enabled.
    return run_process(selected, ["/d", "/v:on", "/s", "/c", `"${script}"`], {
      ...options,
      windowsVerbatimArguments: true,
    });
  }
  return run_process(script, [], { ...options, shell: shell || true });
}

function hook_reference(shell: string, cmd: boolean): (name: string) => string {
  if (cmd) return (name) => `"!${name}!"`;
  if (/(?:^|[\\/])(?:powershell|pwsh)(?:\.exe)?$/i.test(shell))
    return (name) => `"\${env:${name}}"`;
  if (/(?:^|[\\/])fish(?:\.exe)?$/i.test(shell)) return (name) => `"$${name}"`;
  return (name) => `"\${${name}}"`;
}

type ProcessOptions = {
  cwd: string;
  stdio: ["inherit" | "ignore", 2, 2] | ["ignore" | "pipe", "pipe", "pipe"];
  shell?: string | boolean;
  env?: NodeJS.ProcessEnv;
  windowsVerbatimArguments?: boolean;
};

export function run_process(
  executable: string,
  args: readonly string[],
  options: ProcessOptions,
  stdin_text?: string,
): Effect.Effect<CommandOutput, CommandError> {
  return Effect.acquireUseRelease(
    Effect.try({
      try: () => start_process(executable, args, options, stdin_text),
      catch: command_error,
    }),
    ({ output }) =>
      Effect.promise(() => output).pipe(Effect.flatMap(Effect.fromResult)),
    ({ child, group }, exit) =>
      Exit.isSuccess(exit)
        ? Effect.void
        : Effect.promise(() => stop_process(child, group)),
  );
}

function command_error(error: unknown): CommandError {
  return new CommandError({ message: error_message(error) });
}

function start_process(
  executable: string,
  args: readonly string[],
  options: ProcessOptions,
  stdin_text: string | undefined,
) {
  // Editors and foreground hooks must stay in the terminal's process group.
  // Other POSIX children get their own session, so signalling their group
  // cannot signal this CLI or its invoking shell.
  const foreground =
    options.stdio[0] === "inherit" &&
    (process.stdin.isTTY || process.stderr.isTTY || process.stdout.isTTY);
  const detached = process.platform !== "win32" && !foreground;
  const child = spawn(executable, args, { ...options, detached });
  const read_stdout = capture(child.stdout);
  const read_stderr = capture(child.stderr);
  const output = new Promise<Result.Result<CommandOutput, CommandError>>(
    (resolve) => {
      child.on("error", (error) => resolve(Result.fail(command_error(error))));
      child.once("close", (status, signal) => {
        const stdout = read_stdout();
        const stderr = read_stderr();
        resolve(
          Result.succeed({
            status,
            signal,
            stdout: stdout.text,
            stderr: stderr.text,
            stdout_truncated: stdout.truncated,
            stderr_truncated: stderr.truncated,
            stdout_valid_utf8: stdout.valid_utf8,
          }),
        );
      });
    },
  );
  // A child can fail before reading stdin. Its process result still matters.
  child.stdin?.on("error", ignore_stdin_error);
  child.stdin?.end(stdin_text);
  return { child, output, group: detached ? child.pid : undefined };
}

function ignore_stdin_error(): void {}

async function stop_process(child: ChildProcess, group: number | undefined) {
  const reaped = () =>
    child.pid === undefined ||
    child.exitCode !== null ||
    child.signalCode !== null;
  const signal = (name: NodeJS.Signals) => {
    if (group !== undefined && signal_group(group, name)) return;
    if (!reaped()) child.kill(name);
  };
  try {
    signal("SIGTERM");
    if (
      !(await wait_until(
        () => reaped() && (group === undefined || !signal_group(group, 0)),
        TERM_GRACE_MS,
      ))
    )
      signal("SIGKILL");
    // Node reaps the direct child on exit. Do not wait for 'close' here:
    // other processes can still hold the capture pipe ends open.
    await wait_until(reaped, REAP_GRACE_MS);
  } finally {
    child.stdin?.destroy();
    child.stdout?.destroy();
    child.stderr?.destroy();
    if (!reaped()) child.unref();
  }
}

function signal_group(group: number, signal: NodeJS.Signals | 0): boolean {
  try {
    return process.kill(-group, signal);
  } catch (error) {
    if (has_errno(error, "ESRCH") || has_errno(error, "EPERM")) return false;
    throw error;
  }
}

async function wait_until(
  done: () => boolean,
  timeout: number,
): Promise<boolean> {
  const deadline = performance.now() + timeout;
  while (!done()) {
    const remaining = deadline - performance.now();
    if (remaining <= 0) return false;
    await setTimeout(Math.min(remaining, 10));
  }
  return true;
}

/** Drain even after reaching the capture limit; do not kill a noisy Git hook. */
function capture(stream: Readable | null) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  let truncated = false;
  stream?.on("data", (chunk: Buffer) => {
    const kept = chunk.subarray(0, CAPTURE_LIMIT - bytes);
    if (kept.length) {
      chunks.push(kept);
      bytes += kept.length;
    }
    if (kept.length < chunk.length) truncated = true;
  });
  return () => {
    const output = Buffer.concat(chunks, bytes);
    return {
      text: output.toString("utf8"),
      truncated,
      valid_utf8: isUtf8(output),
    };
  };
}
