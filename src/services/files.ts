import { constants } from "node:fs";
import {
  access,
  lstat,
  open,
  readdir,
  readFile,
  realpath,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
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

type DirectoryEntry = { name: string; kind: "file" | "directory" };

export class Files extends Context.Service<
  Files,
  {
    exists(path: string): Effect.Effect<boolean, FileError>;
    read_text(path: string): Effect.Effect<string, FileError>;
    read_template(root: string, path: string): Effect.Effect<string, FileError>;
    list_directory(path: string): Effect.Effect<DirectoryEntry[], FileError>;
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
    read_template: (root, path) =>
      file_effect(path, (signal) => read_template(root, path, signal)),
    list_directory: (path) =>
      file_effect(path, async () => {
        const entries = await readdir(path, { withFileTypes: true });
        const result: DirectoryEntry[] = [];
        for (const entry of entries) {
          if (entry.isFile()) result.push({ name: entry.name, kind: "file" });
          if (entry.isDirectory())
            result.push({ name: entry.name, kind: "directory" });
        }
        return result;
      }),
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

async function read_template(root: string, path: string, signal: AbortSignal) {
  const actual_root = await realpath(root);
  const target = resolve(actual_root, path);
  const expected_parent = dirname(target);
  const parent = await realpath(expected_parent);
  const within = relative(actual_root, parent);
  if (
    parent !== expected_parent ||
    within === ".." ||
    within.startsWith(`..${sep}`) ||
    isAbsolute(within)
  )
    throw new Error(
      "Template directory must be inside the worktree without symlinks",
    );

  const file = join(parent, basename(target));
  const nofollow = constants.O_NOFOLLOW ?? 0;
  // Windows may not offer O_NOFOLLOW. Still reject a link at read time.
  if (!nofollow && !(await lstat(file)).isFile())
    throw new Error("Template must be a regular file");
  const handle = await open(
    file,
    constants.O_RDONLY | nofollow | (constants.O_NONBLOCK ?? 0),
  );
  try {
    if (!(await handle.stat()).isFile())
      throw new Error("Template must be a regular file");
    if ((await realpath(expected_parent)) !== parent)
      throw new Error("Template directory changed during the read");
    return await handle.readFile({ encoding: "utf8", signal });
  } finally {
    await handle.close();
  }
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
