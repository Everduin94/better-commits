import { beforeEach, describe, expect, it, vi } from "vitest";

/** log.ts hands clack stderr, so every human line carries it. */
const STDERR = { output: process.stderr };

const mocked = vi.hoisted(() => ({
  error: vi.fn(),
  execSync: vi.fn(),
}));

vi.mock("child_process", () => ({
  execSync: mocked.execSync,
}));

vi.mock("@clack/prompts", () => ({
  log: {
    error: mocked.error,
  },
}));

vi.mock("picocolors", () => ({
  default: {
    red: (value: string) => value,
  },
}));

vi.mock("./args", () => ({
  flags: {
    git_args: "",
  },
}));

describe("has_staged_changes", () => {
  it("reports staged entries without exiting", async () => {
    const { has_staged_changes } = await import("./git");
    const exit = vi.spyOn(process, "exit");

    mocked.execSync.mockReturnValue(Buffer.from("A  src/git.ts\n"));
    expect(has_staged_changes()).toBe(true);

    mocked.execSync.mockReturnValue(Buffer.from(" M src/git.ts\n"));
    expect(has_staged_changes()).toBe(false);

    expect(exit).not.toHaveBeenCalled();
    expect(mocked.error).not.toHaveBeenCalled();
    exit.mockRestore();
  });
});

describe("ensure_staged_changes", () => {
  beforeEach(() => {
    mocked.error.mockReset();
    mocked.execSync.mockReset();
  });

  it("does not exit when staged changes exist", async () => {
    const { ensure_staged_changes } = await import("./git");
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit");
    });

    mocked.execSync.mockReturnValue(Buffer.from("A  src/git.ts\n"));

    ensure_staged_changes();

    expect(exit).not.toHaveBeenCalled();
    expect(mocked.error).not.toHaveBeenCalled();
  });

  it("exits early when no staged changes exist", async () => {
    const { ensure_staged_changes } = await import("./git");
    const exit = vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("process.exit");
    });

    mocked.execSync.mockReturnValue(Buffer.from(" M src/git.ts\n"));

    expect(() => ensure_staged_changes()).toThrow("process.exit");
    expect(mocked.error).toHaveBeenCalledWith(
      'no changes added to commit (use "git add" and/or "git commit -a")',
      STDERR,
    );
    expect(exit).toHaveBeenCalledWith(0);
  });
});
