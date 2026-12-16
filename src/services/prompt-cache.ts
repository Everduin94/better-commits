import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Context, Effect, Layer, Schema } from "effect";
import * as v from "valibot";
import { error_message } from "../errors";
import { has_errno } from "./files";

export class CacheError extends Schema.TaggedError<
  CacheError,
  { readonly brand: unique symbol }
>()("CacheError", {
  message: Schema.String,
}) {}

export class PromptCache extends Context.Service<
  PromptCache,
  {
    get(key: string): Effect.Effect<string | undefined, CacheError>;
    set(key: string, value: string): Effect.Effect<void, CacheError>;
    readonly clear: Effect.Effect<void, CacheError>;
  }
>()("better-commits/services/PromptCache") {}

const CacheEntries = v.record(v.string(), v.string());

export function file_prompt_cache(cache_path: () => string) {
  const write = (entries: Record<string, string>) =>
    cache_effect(async (signal) => {
      const path = cache_path();
      await mkdir(dirname(path), { mode: 0o700, recursive: true });
      await writeFile(path, JSON.stringify(entries, null, "\t"), {
        mode: 0o600,
        signal,
      });
    });
  const read = Effect.gen(function* () {
    const text = yield* cache_effect(async (signal) => {
      const path = cache_path();
      try {
        return await readFile(path, { encoding: "utf8", signal });
      } catch (error) {
        if (has_errno(error, "ENOENT")) return null;
        throw error;
      }
    });
    if (text === null) return {};
    const entries = parse_entries(text);
    if (entries) return entries;
    yield* write({});
    return {};
  });

  return Layer.succeed(PromptCache, {
    get: (key) =>
      Effect.map(read, (entries) =>
        Object.hasOwn(entries, key) ? entries[key] : undefined,
      ),
    set: Effect.fnUntraced(function* (key: string, value: string) {
      const entries = yield* read;
      yield* write({ ...entries, [key]: value });
    }),
    clear: write({}),
  });
}

function parse_entries(text: string) {
  try {
    const input: unknown = JSON.parse(text);
    const parsed = v.safeParse(CacheEntries, input);
    return parsed.success ? parsed.output : null;
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function cache_effect<A>(
  run: (signal: AbortSignal) => Promise<A>,
): Effect.Effect<A, CacheError> {
  return Effect.tryPromise({
    try: run,
    catch: (error) => new CacheError({ message: error_message(error) }),
  });
}
