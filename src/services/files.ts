import { constants } from "node:fs";
import { access, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { Context, Effect, Layer, Schema } from "effect";
import { error_message } from "../errors";

export class FileError extends Schema.TaggedError<
  FileError,
  { readonly brand: unique symbol }
>()("FileError", {
  path: Schema.String,
  message: Schema.String,
}) {}

export function has_errno(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

export class Files extends Context.Service<
  Files,
  {
    exists(path: string): Effect.Effect<boolean, FileError>;
    read_text(path: string): Effect.Effect<string, FileError>;
    write_text(path: string, text: string): Effect.Effect<void, FileError>;
    realpath(path: string): Effect.Effect<string, FileError>;
    check_directory(path: string): Effect.Effect<void, FileError>;
  }
>()("better-commits/services/Files") {
  static readonly layer = Layer.succeed(Files, {
    exists: (path) =>
      file_effect(path, async () => {
        try {
          await access(path);
          return true;
        } catch (error) {
          if (has_errno(error, "ENOENT") || has_errno(error, "ENOTDIR"))
            return false;
          throw error;
        }
      }),
    read_text: (path) =>
      file_effect(path, (signal) =>
        readFile(path, { encoding: "utf8", signal }),
      ),
    write_text: (path, text) =>
      file_effect(path, (signal) => writeFile(path, text, { signal })),
    realpath: (path) => file_effect(path, () => realpath(path)),
    check_directory: (path) =>
      file_effect(path, async () => {
        if (!(await stat(path)).isDirectory())
          throw new Error(`Not a directory: ${path}`);
        await access(path, constants.X_OK);
      }),
  });
}

function file_effect<A>(
  path: string,
  run: (signal: AbortSignal) => Promise<A>,
): Effect.Effect<A, FileError> {
  return Effect.tryPromise({
    try: run,
    catch: (error) => new FileError({ path, message: error_message(error) }),
  });
}
