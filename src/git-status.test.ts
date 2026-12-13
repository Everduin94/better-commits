import { beforeEach, describe, expect, it, vi } from "vitest";

/** log.ts hands clack stderr, so every human line carries it. */
const STDERR = { output: process.stderr };

const mocked = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  execSync: vi.fn(),
}));

vi.mock("child_process", () => ({
  execSync: mocked.execSync,
}));

vi.mock("@clack/prompts", () => ({
  log: {
    success: mocked.success,
    error: mocked.error,
  },
}));

vi.mock("picocolors", () => ({
  default: {
    green: (value: string) => value,
    red: (value: string) => value,
  },
}));

vi.mock("./args", () => ({
  flags: {
    git_args: "",
  },
}));

describe("git_status", () => {
  beforeEach(() => {
    mocked.error.mockReset();
    mocked.execSync.mockReset();
  });

  it("splits staged and unstaged entries from the porcelain output", async () => {
    const { git_status } = await import("./git");

    mocked.execSync.mockReturnValue(
      Buffer.from("M  src/args.ts\n M src/git.ts\n?? src/new.ts\n\n"),
    );

    expect(git_status()).toEqual({
      index: ["src/args.ts"],
      work_tree: ["src/git.ts", "src/new.ts"],
    });
  });

  it("reports the failure and returns empty lists when git status throws", async () => {
    const { git_status } = await import("./git");

    mocked.execSync.mockImplementation(() => {
      throw new Error("not a git repository");
    });

    expect(git_status()).toEqual({ index: [], work_tree: [] });
    expect(mocked.error).toHaveBeenCalledWith(
      expect.stringContaining("Failed to git status"),
      STDERR,
    );
    expect(mocked.error).toHaveBeenCalledWith(
      expect.stringContaining("not a git repository"),
      STDERR,
    );
  });
});

describe("git_add", () => {
  beforeEach(() => {
    mocked.success.mockReset();
    mocked.error.mockReset();
    mocked.execSync.mockReset();
  });

  it("stages the files it is given", async () => {
    const { git_add } = await import("./git");

    mocked.execSync.mockReturnValue(Buffer.from(""));

    git_add(["src/args.ts", "src/git.ts"]);

    expect(mocked.execSync).toHaveBeenCalledWith(
      "git  add src/args.ts src/git.ts",
      { stdio: "pipe" },
    );
    expect(mocked.success).toHaveBeenCalledWith(
      "Changes successfully staged",
      STDERR,
    );
  });

  it("does nothing when there is no file to stage", async () => {
    const { git_add } = await import("./git");

    git_add([]);

    expect(mocked.execSync).not.toHaveBeenCalled();
    expect(mocked.success).not.toHaveBeenCalled();
  });

  it("reports the failure when git add throws", async () => {
    const { git_add } = await import("./git");

    mocked.execSync.mockImplementation(() => {
      throw new Error("index.lock exists");
    });

    git_add(["src/args.ts"]);

    expect(mocked.error).toHaveBeenCalledWith(
      "Failed to stage changes",
      STDERR,
    );
    expect(mocked.success).not.toHaveBeenCalled();
  });
});
