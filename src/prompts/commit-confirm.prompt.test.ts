import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { CommitState, Config } from "../valibot-state";
import { CommitConfirmPrompt } from "./commit-confirm.prompt";

const mocked = vi.hoisted(() => ({
  dry_run: false,
  interactive: false,
  execSync: vi.fn(),
  run_git: vi.fn(),
  ensure_staged_changes: vi.fn(),
  note: vi.fn(),
  log: vi.fn(),
}));

vi.mock("child_process", () => ({ execSync: mocked.execSync }));
vi.mock("../json-git", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../json-git")>()),
  run_git: mocked.run_git,
}));
vi.mock("@clack/prompts", () => ({
  log: { info: mocked.log, error: mocked.log, success: mocked.log },
  note: mocked.note,
}));
vi.mock("../args", () => ({
  flags: {
    git_args: "",
    get interactive() {
      return mocked.interactive;
    },
    get dry_run() {
      return mocked.dry_run;
    },
  },
}));
vi.mock("../git", () => ({
  ensure_staged_changes: mocked.ensure_staged_changes,
}));

const sha = "32b47164b342ca28fab1760b1a829e5370d27ba2";
const planned = 'feat(cli): keep $HOME and "quotes"';
const actual = "feat(cli): updated by hook\n\nHooked: yes";
const state = parse(CommitState, {
  type: "feat",
  scope: "cli",
  title: 'keep $HOME and "quotes"',
});

function result(status: number, stdout = "", stderr = "") {
  return {
    status,
    stdout,
    stderr,
    signal: null,
    stdout_truncated: false,
    stderr_truncated: false,
  };
}

function fixture(config: Record<string, unknown> = {}) {
  const cache = { get: vi.fn(), set: vi.fn(), clear: vi.fn() };
  return {
    prompt: new CommitConfirmPrompt(parse(Config, config), state, cache),
    cache,
  };
}

beforeEach(() => {
  mocked.dry_run = false;
  mocked.interactive = false;
  vi.resetAllMocks();
  mocked.run_git.mockImplementation(async (args: string[]) => {
    if (args.includes("diff")) return result(1);
    if (args.includes("show")) return result(0, `${sha}\0${actual}\n`);
    if (args.includes("--show-current")) return result(0, "main\n");
    return result(0, "[main 32b4716] feat(cli): updated by hook\n");
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("CommitConfirmPrompt JSON result", () => {
  it("runs Git with literal arguments and returns the persisted message and full object ID", async () => {
    const { prompt, cache } = fixture({ confirm_with_editor: true });
    const options = ["--git-dir=/repo with space/.git"];
    const outcome = await prompt.run_json(options);

    expect(outcome.error).toBeUndefined();
    expect(outcome.result).toMatchObject({
      message: actual,
      planned_message: planned,
      committed: true,
      sha,
      branch: "main",
      git_argv: ["git", ...options, "commit", "-m", planned],
      git_cwd: process.cwd(),
      output: "[main 32b4716] feat(cli): updated by hook",
    });
    expect(mocked.run_git).toHaveBeenNthCalledWith(
      2,
      [...options, "commit", "-m", planned],
      process.cwd(),
    );
    expect(mocked.note).toHaveBeenCalledWith(
      expect.stringContaining("keep $HOME"),
      "Commit Preview",
      expect.objectContaining({ output: process.stderr }),
    );
    expect(mocked.execSync).not.toHaveBeenCalled();
    expect(cache.get).not.toHaveBeenCalled();
    expect(cache.clear).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
  });

  it("returns the planned commit in a dry run and doesn't read commit metadata", async () => {
    mocked.dry_run = true;
    const outcome = await fixture().prompt.run_json([]);

    expect(outcome.error).toBeUndefined();
    expect(outcome.result).toMatchObject({
      committed: false,
      planned_message: planned,
      git_argv: expect.arrayContaining(["--dry-run", "--porcelain"]),
    });
    expect(mocked.run_git.mock.calls.flat(2)).not.toContain("show");
  });

  it("keeps diagnostics and the plan when Git rejects the commit", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    mocked.run_git
      .mockResolvedValueOnce(result(1))
      .mockResolvedValueOnce(result(37, "", "hook failed\n"));
    const outcome = await fixture().prompt.run_json([]);

    expect(outcome.error).toBe("Commit failed: Git exited with status 37");
    expect(outcome.result).toMatchObject({
      committed: false,
      planned_message: planned,
      stderr: "hook failed",
    });
    expect(stderr).toHaveBeenCalledWith("hook failed\n");
    expect(mocked.run_git).toHaveBeenCalledTimes(2);
  });

  it("keeps the completed action when reading commit metadata fails", async () => {
    mocked.run_git
      .mockResolvedValueOnce(result(1))
      .mockResolvedValueOnce(result(0))
      .mockResolvedValueOnce(result(128));
    const outcome = await fixture().prompt.run_json([]);

    expect(outcome.error).toContain("Commit succeeded");
    expect(outcome.result).toMatchObject({
      committed: true,
      planned_message: planned,
    });
  });

  it.each([
    [0, "no changes added to commit"],
    [128, "Failed to check staged changes"],
  ])("doesn't commit on staged probe status %d", async (status, message) => {
    mocked.run_git.mockResolvedValueOnce(result(status));
    const outcome = await fixture().prompt.run_json([]);

    expect(outcome.error).toContain(message);
    expect(outcome.result).toBeUndefined();
    expect(mocked.run_git).toHaveBeenCalledTimes(1);
    expect(mocked.note).not.toHaveBeenCalled();
  });
});

describe("CommitConfirmPrompt human path", () => {
  it("keeps the editor and configured shell for a human confirmation", async () => {
    mocked.interactive = true;
    vi.spyOn(process, "exit").mockImplementation(() => {
      throw new Error("exit");
    });
    const { prompt } = fixture({
      confirm_with_editor: true,
      overrides: { shell: "/bin/bash" },
    });
    await expect(prompt.run()).rejects.toThrow("exit");
    expect(mocked.execSync).toHaveBeenCalledWith(
      expect.stringMatching(/ --edit$/),
      { stdio: ["inherit", 2, 2], shell: "/bin/bash" },
    );
    expect(mocked.run_git).not.toHaveBeenCalled();
  });
});
