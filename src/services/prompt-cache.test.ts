import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CacheError, file_prompt_cache, PromptCache } from "./prompt-cache";

let directory: string;
let path: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "better-commits-cache-"));
  path = join(directory, "cache.json");
});
afterEach(() => rmSync(directory, { force: true, recursive: true }));

function get(key: string, cache_path = path) {
  return Effect.runPromise(
    Effect.flatMap(PromptCache, (cache) => cache.get(key)).pipe(
      Effect.provide(file_prompt_cache(() => cache_path)),
    ),
  );
}

describe("FilePromptCache", () => {
  it("returns the cached value for a key", async () => {
    writeFileSync(path, JSON.stringify({ foo: "bar" }));
    expect(await get("foo")).toBe("bar");
  });

  it("returns undefined and does not create a cache for ENOENT", async () => {
    expect(await get("foo")).toBeUndefined();
    expect(existsSync(path)).toBe(false);
  });

  it.each([
    ["invalid JSON", "not json"],
    ["null", "null"],
    ["an array", "[1,2,3]"],
    ["a string", '"oops"'],
    ["a number", "42"],
  ])("resets the cache when the file contains %s", async (_label, contents) => {
    writeFileSync(path, contents);
    expect(await get("foo")).toBeUndefined();
    expect(readFileSync(path, "utf8")).toBe(JSON.stringify({}, null, "\t"));
  });

  it("reports unexpected read errors as typed failures", async () => {
    writeFileSync(path, "a regular file");
    await expect(
      get("foo", join(path, "cannot-traverse")),
    ).rejects.toBeInstanceOf(CacheError);
  });

  it("doesn't access the filesystem before the effect runs", async () => {
    const layer = file_prompt_cache(() => path);
    const write = Effect.flatMap(PromptCache, (cache) =>
      cache.set("foo", "value"),
    );
    const program = write.pipe(Effect.provide(layer));
    expect(existsSync(path)).toBe(false);
    await Effect.runPromise(program);
    expect(await get("foo")).toBe("value");
  });
});
