import { afterEach, describe, expect, it, vi } from "vitest";
import { parse_branch_runtime_flags } from "./branch-args";

describe("parse_branch_runtime_flags", () => {
  it("maps branch flags into branch_state keys", () => {
    const parsed = parse_branch_runtime_flags([
      "--user",
      "erik",
      "--type",
      "feat",
      "--scope",
      "cli",
      "--ticket",
      "ABC-123",
      "--description",
      "add-parser",
      "--branch-version",
      "1.2.0",
    ]);

    expect(parsed.branch_state).toEqual({
      user: "erik",
      type: "feat",
      scope: "cli",
      ticket: "ABC-123",
      description: "add-parser",
      version: "1.2.0",
    });
  });

  it("maps --checkout into checkout", () => {
    const parsed = parse_branch_runtime_flags(["--checkout", "worktree"]);

    expect(parsed.branch_state).toEqual({
      checkout: "worktree",
    });
  });

  it("does not set checkout when --checkout is omitted", () => {
    const parsed = parse_branch_runtime_flags([
      "--type",
      "feat",
      "--description",
      "add-parser",
    ]);

    expect(parsed.branch_state).toEqual({
      type: "feat",
      description: "add-parser",
    });
  });

  it("normalizes description whitespace like the interactive prompt", () => {
    const parsed = parse_branch_runtime_flags([
      "--description",
      "Add Parser Support",
    ]);

    expect(parsed.branch_state).toEqual({
      description: "add-parser-support",
    });
  });

  it("honors interactive flag semantics", () => {
    const default_flags = parse_branch_runtime_flags([]);
    const explicit_interactive = parse_branch_runtime_flags(["--interactive"]);
    const no_interactive = parse_branch_runtime_flags(["--no-interactive"]);

    expect(default_flags.no_interactive).toBe(false);
    expect(explicit_interactive.no_interactive).toBe(false);
    expect(no_interactive.no_interactive).toBe(true);
  });

  it("parses git-dir and work-tree into git_args", () => {
    const parsed = parse_branch_runtime_flags([
      "--git-dir",
      "/tmp/repo/.git",
      "--work-tree",
      "/tmp/repo",
    ]);

    expect(parsed.git_args).toBe(
      "--git-dir=/tmp/repo/.git --work-tree=/tmp/repo",
    );
    expect(parsed.git_options).toEqual([
      "--git-dir=/tmp/repo/.git",
      "--work-tree=/tmp/repo",
    ]);
  });

  it("preserves spaces in git-dir and work-tree options", () => {
    const parsed = parse_branch_runtime_flags([
      "--git-dir",
      "/tmp/my repo/.git",
      "--work-tree",
      "/tmp/my repo",
    ]);

    expect(parsed.git_options).toEqual([
      "--git-dir=/tmp/my repo/.git",
      "--work-tree=/tmp/my repo",
    ]);
  });
});

describe("--json", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("parses --json", () => {
    expect(parse_branch_runtime_flags(["--json"]).json).toBe(true);
  });

  it("remembers an explicitly requested interactive run", () => {
    expect(
      parse_branch_runtime_flags(["--json", "--interactive"])
        .interactive_requested,
    ).toBe(true);
    expect(parse_branch_runtime_flags(["--json"]).interactive_requested).toBe(
      false,
    );
  });

  it("turns interactive mode off, prompts cannot be a single document", async () => {
    vi.spyOn(process, "argv", "get").mockReturnValue([
      "node",
      "better-branch",
      "--json",
    ]);

    const { branch_flags } = await import("./branch-args");

    expect(branch_flags.json).toBe(true);
    expect(branch_flags.interactive).toBe(false);
  });
});
