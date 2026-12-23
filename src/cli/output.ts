import type { Writable } from "node:stream";
import type { JsonPayload } from "../utils/json-payload";
import type { PullRequestPayload } from "../utils/pr/output";

export type CliOutput = {
  exit_code: number;
  stdout?: string | JsonPayload | PullRequestPayload;
};

export async function flush_output(
  reply: CliOutput,
  stdout: Writable,
  stderr: Writable,
): Promise<number> {
  const output = reply.stdout;
  const text =
    typeof output === "string"
      ? output
      : output && `${JSON.stringify(output, null, 2)}\n`;
  const stdout_ok = text === undefined || (await write(stdout, text));
  // Drain queued diagnostics, but a closed stderr does not invalidate an
  // operation or a document successfully written to stdout.
  await write(stderr, "");
  return stdout_ok ? reply.exit_code : 1;
}

function write(stream: Writable, text: string): Promise<boolean> {
  return new Promise((resolve) =>
    stream.write(text, (error) => resolve(!error)),
  );
}
