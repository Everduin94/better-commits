import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { CommitState, Config } from "../valibot-state";

const mocked = vi.hoisted(() => ({
  dry_run: false,
  json: true,
  staged: true,
  execSync: vi.fn(),
  ensure_staged_changes: vi.fn(),
  note: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  emit_json: vi.fn(),
  exit_json: vi.fn(),
}));

vi.mock("child_process", () => ({
  execSync: mocked.execSync,
}));

vi.mock("@clack/prompts", () => ({
  log: {
    info: mocked.info,
    error: mocked.error,
    success: mocked.success,
  },
  note: mocked.note,
  isCancel: () => false,
  confirm: vi.fn(),
}));

vi.mock("../args", () => ({
  flags: {
    get git_args() {
      return "";
    },
    get interactive() {
      return false;
    },
    get dry_run() {
      return mocked.dry_run;
    },
    get json() {
      return mocked.json;
    },
  },
}));

vi.mock("../git", () => ({
  ensure_staged_changes: mocked.ensure_staged_changes,
  has_staged_changes: () => mocked.staged,
}));

vi.mock("../json-output", () => ({
  is_json_mode: () => mocked.json,
  emit_json: mocked.emit_json,
  exit_with_json: (payload: unknown, code: number) => {
    mocked.exit_json(payload, code);
    throw new Error(`exit ${code}`);
  },
}));

vi.mock("../utils", async () => {
  const actual = await vi.importActual<typeof import("../utils")>("../utils");
  return { ...actual, get_package_version: () => "1.2.3" };
});

const commit_state = parse(CommitState, {
  type: "feat",
  scope: "cli",
  title: "add json output",
});

const config = parse(Config, {});

function prompt_cache() {
  return { get: () => "", set: vi.fn(), clear: vi.fn() };
}

describe("CommitConfirmPrompt json output", () => {
  beforeEach(() => {
    mocked.dry_run = false;
    mocked.json = true;
    mocked.staged = true;
    mocked.execSync.mockReset();
    mocked.execSync.mockImplementation((command: string) => {
      if (command.includes("rev-parse")) return Buffer.from("abc1234\n");
      if (command.includes("branch --show-current"))
        return Buffer.from("main\n");
      return Buffer.from("[main abc1234] feat(cli): add json output\n");
    });
    mocked.note.mockReset();
    mocked.emit_json.mockReset();
    mocked.exit_json.mockReset();
    mocked.success.mockReset();
    mocked.ensure_staged_changes.mockReset();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("emits the commit state, message and sha", async () => {
    const { CommitConfirmPrompt } = await import("./commit-confirm.prompt");

    await new CommitConfirmPrompt(
      config,
      commit_state,
      prompt_cache() as never,
    ).run();

    expect(mocked.emit_json).toHaveBeenCalledTimes(1);
    expect(mocked.emit_json).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "better-commits",
        ok: true,
        dry_run: false,
        error: null,
        state: expect.objectContaining({ type: "feat", scope: "cli" }),
        result: expect.objectContaining({
          message: "feat(cli): add json output",
          committed: true,
          sha: "abc1234",
          branch: "main",
          output: "[main abc1234] feat(cli): add json output",
        }),
      }),
    );
    // the preview goes to stderr; stdout is the document alone
    expect(mocked.note).toHaveBeenCalledWith(
      // the preview is colorized wherever the terminal supports it
      expect.stringContaining("add json output"),
      "Commit Preview",
      expect.objectContaining({ output: process.stderr }),
    );
  });

  it("reports a dry run as not committed", async () => {
    mocked.dry_run = true;
    mocked.execSync.mockReturnValue(Buffer.from("A  src/index.ts\n"));
    const { CommitConfirmPrompt } = await import("./commit-confirm.prompt");

    await new CommitConfirmPrompt(
      config,
      commit_state,
      prompt_cache() as never,
    ).run();

    const payload = mocked.emit_json.mock.calls[0][0];
    expect(payload.dry_run).toBe(true);
    expect(payload.result.committed).toBe(false);
    expect(payload.result.sha).toBeNull();
    expect(payload.result.git_command).toContain("--dry-run");
  });

  it("fails the document when git rejects the commit", async () => {
    mocked.execSync.mockImplementation((command: string) => {
      if (command.includes("commit -m")) throw new Error("hook failed");
      return Buffer.from("");
    });
    const { CommitConfirmPrompt } = await import("./commit-confirm.prompt");

    await expect(
      new CommitConfirmPrompt(
        config,
        commit_state,
        prompt_cache() as never,
      ).run(),
    ).rejects.toThrow("exit 1");

    expect(mocked.exit_json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: false,
        error: "commit failed: hook failed",
      }),
      1,
    );
  });

  it("fails the document when nothing is staged", async () => {
    mocked.staged = false;
    const { CommitConfirmPrompt } = await import("./commit-confirm.prompt");

    await expect(
      new CommitConfirmPrompt(
        config,
        commit_state,
        prompt_cache() as never,
      ).run(),
    ).rejects.toThrow("exit 1");

    expect(mocked.ensure_staged_changes).not.toHaveBeenCalled();
    expect(mocked.exit_json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: false,
        error: expect.stringContaining("no changes added to commit"),
      }),
      1,
    );
  });
});
