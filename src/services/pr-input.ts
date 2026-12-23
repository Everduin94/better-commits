import { isUtf8 } from "node:buffer";
import { fstatSync, statSync } from "node:fs";
import { addAbortSignal } from "node:stream";
import { Context, Effect, Layer } from "effect";
import { error_message } from "../errors";
import { pr_error, type PullRequestError } from "../pull-request-error";

export class PrInput extends Context.Service<
  PrInput,
  { readonly read: Effect.Effect<string | null, PullRequestError> }
>()("better-commits/services/PrInput") {
  static readonly layer = Layer.succeed(PrInput, {
    read: Effect.tryPromise({
      try: read_stdin,
      catch: (error) =>
        pr_error(
          "INPUT_INVALID",
          `Could not read stdin: ${error_message(error)}`,
        ),
    }),
  });
}

async function read_stdin(signal: AbortSignal): Promise<string | null> {
  const input = process.stdin;
  if (input.isTTY) return null;
  const stdin = fstatSync(0);
  if (stdin.isCharacterDevice()) {
    if (process.platform === "win32") return null;
    // Node can replace a closed fd 0 with /dev/null before running JS.
    const null_device = statSync("/dev/null");
    if (null_device.isCharacterDevice() && stdin.rdev === null_device.rdev)
      return null;
    throw new Error(
      "Unsupported stdin character device. Use --no-stdin for an ad hoc pull request.",
    );
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of addAbortSignal(signal, input)) {
    if (!Buffer.isBuffer(chunk)) throw new Error("Expected binary stdin");
    size += chunk.length;
    if (size > 16 * 1024 * 1024) throw new Error("JSON input exceeds 16 MiB");
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks, size);
  if (!isUtf8(buffer)) throw new Error("JSON input is not UTF-8");
  return buffer.toString("utf8");
}
