import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { Readable } from "node:stream";

const CAPTURE_LIMIT = 1024 * 1024;

type GitOutput = {
  status: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  stdout_truncated: boolean;
  stderr_truncated: boolean;
};

/** Resolve explicit --git-dir/--work-tree paths before changing directories. */
export function absolute_git_options(options: string[]): string[] {
  return options.map((option) => {
    const separator = option.indexOf("=");
    return `${option.slice(0, separator + 1)}${resolve(option.slice(separator + 1))}`;
  });
}

/** Run Git without a shell or stdin. Drain both streams even beyond the capture limit. */
export async function run_git(
  args: readonly string[],
  cwd = process.cwd(),
): Promise<GitOutput> {
  const child = spawn("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const read_stdout = capture(child.stdout);
  const read_stderr = capture(child.stderr);

  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status, signal) => {
      const stdout = read_stdout();
      const stderr = read_stderr();
      resolve({
        status,
        signal,
        stdout: stdout.text,
        stderr: stderr.text,
        stdout_truncated: stdout.truncated,
        stderr_truncated: stderr.truncated,
      });
    });
  });
}

export function git_status_message(output: GitOutput): string {
  return output.signal
    ? `Git was terminated by ${output.signal}`
    : `Git exited with status ${output.status}`;
}

export function git_result_output(output: GitOutput) {
  if (output.stderr) process.stderr.write(output.stderr);
  if (output.stderr_truncated) {
    process.stderr.write("\n[Git stderr exceeded 1 MiB and was truncated]\n");
  }

  return {
    output: output.stdout.trim(),
    stderr: output.stderr.trim(),
    output_truncated: output.stdout_truncated,
    stderr_truncated: output.stderr_truncated,
  };
}

function capture(stream: Readable) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  let truncated = false;
  stream.on("data", (chunk: Buffer) => {
    const kept = chunk.subarray(0, CAPTURE_LIMIT - bytes);
    if (kept.length) {
      bytes += kept.length;
      chunks.push(kept);
    }
    if (kept.length < chunk.length) truncated = true;
  });

  return () => ({
    text: Buffer.concat(chunks, bytes).toString("utf8"),
    truncated,
  });
}
