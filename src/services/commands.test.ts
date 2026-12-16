import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cause, Effect, Exit } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError, Commands } from "./commands";

let cwd: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "better-commits-command-"));
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

function with_shell(shell: string) {
  return Effect.flatMap(Commands, (commands) =>
    commands.git({ cwd, git_options: [] }, ["--version"], "capture", shell),
  ).pipe(Effect.provide(Commands.layer));
}

describe("Commands live", () => {
  it("reports a launch failure as a typed error, not a Git exit status", async () => {
    await expect(
      Effect.runPromise(with_shell(join(cwd, "missing-shell"))),
    ).rejects.toBeInstanceOf(CommandError);
  });

  it.skipIf(process.platform === "win32")(
    "starts lazily and reaps a TERM-ignoring child on Effect interruption",
    async () => {
      const fixture = join(cwd, "test shell");
      const pid_file = join(cwd, "child.pid");
      writeFileSync(
        fixture,
        '#!/bin/sh\ntrap "" TERM\nprintf "%s" "$$" > child.pid.tmp\nmv child.pid.tmp child.pid\nexec sleep 4\n',
        { mode: 0o755 },
      );
      const action = with_shell(fixture);
      expect(existsSync(pid_file)).toBe(false);

      const abort = new AbortController();
      const exit = Effect.runPromiseExit(action, { signal: abort.signal });
      let settled = false;
      void exit.then(() => {
        settled = true;
      });
      try {
        await vi.waitFor(() => expect(existsSync(pid_file)).toBe(true));
        const pid = Number(readFileSync(pid_file, "utf8"));
        expect(pid).toBeGreaterThan(0);
        expect(() => process.kill(pid, 0)).not.toThrow();
        abort.abort();
        await vi.waitFor(() => expect(settled).toBe(true), { timeout: 800 });
        const outcome = await exit;
        expect(
          Exit.isFailure(outcome) && Cause.hasInterruptsOnly(outcome.cause),
        ).toBe(true);
        await vi.waitFor(() =>
          expect(() => process.kill(pid, 0)).toThrow(/ESRCH/),
        );
      } finally {
        abort.abort();
      }
    },
  );
});
