import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { Files } from "./files";

function access_template<A, E>(
  f: (files: Files["Service"]) => Effect.Effect<A, E>,
) {
  return Effect.runPromise(Files.use(f).pipe(Effect.provide(Files.layer)));
}

it.skipIf(process.platform === "win32").each(["leaf", "parent", "directory"])(
  "checks a template again if its %s changes after discovery",
  async (target) => {
    const tmp = mkdtempSync(join(tmpdir(), "pr-template-"));
    try {
      const root = join(tmp, "repo");
      const folder = join(root, ".github");
      const relative = ".github/pull_request_template.md";
      const file = join(root, relative);
      const outside = join(tmp, "outside");
      mkdirSync(folder, { recursive: true });
      mkdirSync(outside);
      writeFileSync(file, "safe");
      writeFileSync(
        join(outside, "pull_request_template.md"),
        "external sentinel",
      );
      expect(
        await access_template((files) => files.list_directory(folder)),
      ).toEqual([{ name: "pull_request_template.md", kind: "file" }]);
      expect(
        await access_template((files) => files.read_template(root, relative)),
      ).toBe("safe");
      if (target === "parent") {
        renameSync(folder, join(root, "moved"));
        symlinkSync(outside, folder, "dir");
      } else {
        rmSync(file);
        if (target === "leaf")
          symlinkSync(join(outside, "pull_request_template.md"), file);
        else mkdirSync(file);
      }
      await expect(
        access_template((files) => files.read_template(root, relative)),
      ).rejects.toThrow();
    } finally {
      rmSync(tmp, { force: true, recursive: true });
    }
  },
);
