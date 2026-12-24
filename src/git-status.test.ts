import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect, Layer } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { git_add, git_status } from "./git";
import { CommandError, Commands } from "./services/commands";
import { Terminal } from "./services/terminal";
import { fake_services, git_output, repo } from "./test/fake-services";

let fake: ReturnType<typeof fake_services>;
beforeEach(() => {
  fake = fake_services();
});

describe("git_status", () => {
  it("splits staged and unstaged entries from the NUL-delimited porcelain output", async () => {
    fake.git.mockReturnValue(
      Effect.succeed(
        git_output(0, "M  src/args.ts\0 M src/git.ts\0?? src/new.ts\0"),
      ),
    );
    expect(await fake.run(git_status(repo))).toEqual({
      index: [{ path: "src/args.ts" }],
      work_tree: [{ path: "src/git.ts" }, { path: "src/new.ts" }],
    });
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
      "status",
      "--porcelain=v1",
      "-z",
    ]);
  });

  it("reports Git status failures instead of presenting an empty status list", async () => {
    fake.git.mockReturnValue(
      Effect.fail(new CommandError({ message: "not a git repository" })),
    );
    await expect(fake.run(git_status(repo))).rejects.toThrow(
      "Failed to git status: not a git repository",
    );
  });

  it("consumes rename pairs without mixing the source and target paths", async () => {
    fake.git.mockReturnValue(
      Effect.succeed(
        git_output(
          0,
          "RM new file\0old file\0 R new unstaged\0old unstaged\0?? line\nbreak\0",
        ),
      ),
    );
    expect(await fake.run(git_status(repo))).toEqual({
      index: [{ path: "new file", renamed_from: "old file" }],
      work_tree: [
        { path: "new file" },
        { path: "new unstaged", renamed_from: "old unstaged" },
        { path: "line\nbreak" },
      ],
    });
  });

  it.each([{ stdout_truncated: true }, { stdout_valid_utf8: false }])(
    "refuses lossy status before staging: %o",
    async (override) => {
      fake.git.mockReturnValue(
        Effect.succeed({ ...git_output(0, "?? plausible\0"), ...override }),
      );
      await expect(fake.run(git_status(repo))).rejects.toThrow(
        /truncated or contained non-UTF-8/,
      );
    },
  );
});

describe("git_add", () => {
  it("stages only the literal files it is given", async () => {
    fake.git.mockReturnValue(Effect.succeed(git_output()));
    const paths = [
      "src/args.ts",
      "src/git.ts",
      "--all",
      ":(glob)*",
      "space and \n line",
    ];
    await fake.run(
      git_add(
        repo,
        paths.map((path) => ({ path })),
      ),
    );
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
      "--literal-pathspecs",
      "add",
      "--",
      ...paths,
    ]);
    expect(fake.terminal.log).toHaveBeenCalledWith(
      "success",
      "Changes successfully staged",
    );
  });

  it("does nothing when there is no file to stage", async () => {
    await fake.run(git_add(repo, []));
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.terminal.log).not.toHaveBeenCalledWith(
      "success",
      expect.any(String),
    );
  });

  it("reports the failure when git add fails", async () => {
    fake.git.mockReturnValue(
      Effect.fail(new CommandError({ message: "index.lock exists" })),
    );
    await expect(
      fake.run(git_add(repo, [{ path: "src/args.ts" }])),
    ).rejects.toThrow("Failed to stage changes: index.lock exists");
    expect(fake.terminal.log).not.toHaveBeenCalledWith(
      "success",
      expect.any(String),
    );
  });

  it.skipIf(process.platform === "win32")(
    "round-trips literal status paths without staging unrelated files",
    async () => {
      const cwd = mkdtempSync(join(tmpdir(), "better-commits-staging-"));
      const run = (args: string[]) =>
        execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" });
      // A Git hook or rebase --exec can point child Git commands at the caller's repo.
      for (const key of Object.keys(process.env)) {
        if (/^GIT_/i.test(key)) vi.stubEnv(key, undefined);
      }
      try {
        run(["init", "--quiet", "--template="]);
        const selected = [
          "--all",
          ":(glob)*",
          "$(printf expansion)\nfile",
          "leading space ",
        ];
        for (const path of [...selected, "unrelated.txt"])
          writeFileSync(join(cwd, path), "contents");
        const test_repo = { ...repo, cwd };
        const terminal = Layer.succeed(Terminal, {
          banner: () => Effect.void,
          log: () => Effect.void,
          note: () => Effect.void,
          preview: () => Effect.void,
          columns: Effect.succeed(80),
          diagnostic: () => Effect.void,
          can_prompt: Effect.succeed(false),
          confirm: () => Effect.die("unexpected prompt"),
          text: () => Effect.die("unexpected prompt"),
          select: () => Effect.die("unexpected prompt"),
          multiselect: () => Effect.die("unexpected prompt"),
        });
        const program = Effect.gen(function* () {
          const status = yield* git_status(test_repo);
          yield* git_add(
            test_repo,
            status.work_tree.filter(({ path }) => selected.includes(path)),
          );
        });
        await Effect.runPromise(
          program.pipe(
            Effect.provide(Layer.mergeAll(Commands.layer, terminal)),
          ),
        );
        expect(
          run(["diff", "--cached", "--name-only", "-z"])
            .split("\0")
            .filter(Boolean)
            .sort(),
        ).toEqual(selected.sort());
      } finally {
        vi.unstubAllEnvs();
        rmSync(cwd, { recursive: true, force: true });
      }
    },
  );
});
