import { describe, expect, it } from "vitest";
import { parse } from "valibot";
import { BranchState, CommitState } from "../valibot-state";
import {
  JSON_SCHEMA_VERSION,
  build_branch_payload,
  build_commit_payload,
} from "./json-payload";

describe("build_commit_payload", () => {
  it("is ok when there is no error", () => {
    const payload = build_commit_payload({
      version: "1.2.3",
      dry_run: false,
      state: parse(CommitState, { type: "feat", title: "add json" }),
      result: { message: "feat: add json" },
    });

    expect(payload.ok).toBe(true);
    expect(payload.error).toBeNull();
    expect(payload.schema_version).toBe(JSON_SCHEMA_VERSION);
    expect(payload.tool).toBe("better-commits");
    expect(payload.command).toBe("commit");
    expect(payload.version).toBe("1.2.3");
    expect(payload.state).toEqual(
      expect.objectContaining({ type: "feat", title: "add json" }),
    );
  });

  it("fills the result defaults so every consumer sees the same keys", () => {
    const payload = build_commit_payload({
      version: "1.2.3",
      dry_run: true,
      result: { planned_message: "feat: add json" },
    });

    expect(payload.result).toEqual({
      message: null,
      planned_message: "feat: add json",
      preview: null,
      git_command: "",
      git_argv: [],
      git_cwd: "",
      committed: false,
      sha: null,
      branch: null,
      output: "",
      stderr: "",
      output_truncated: false,
      stderr_truncated: false,
    });
  });

  it("is not ok when an error is set and keeps the result null", () => {
    const payload = build_commit_payload({
      version: "1.2.3",
      dry_run: false,
      error: "no changes added to commit",
    });

    expect(payload.ok).toBe(false);
    expect(payload.error).toBe("no changes added to commit");
    expect(payload.state).toBeNull();
    expect(payload.result).toBeNull();
  });
});

describe("build_branch_payload", () => {
  it("defaults the branch result keys", () => {
    const payload = build_branch_payload({
      version: "1.2.3",
      dry_run: false,
      state: parse(BranchState, { type: "feat", description: "add-json" }),
      result: { branch: "feat/add-json" },
    });

    expect(payload.ok).toBe(true);
    expect(payload.tool).toBe("better-branch");
    expect(payload.command).toBe("branch");
    expect(payload.result).toEqual({
      branch: "feat/add-json",
      checkout: "branch",
      worktree_path: null,
      created: false,
      would_create_branch: false,
      worktree_created: false,
      git_command: "",
      git_argv: [],
      git_cwd: "",
      output: "",
      stderr: "",
      output_truncated: false,
      stderr_truncated: false,
    });
  });

  it("is not ok when a branch name is rejected", () => {
    const payload = build_branch_payload({
      version: "1.2.3",
      dry_run: false,
      error: "'bad name' is not a valid branch name [git-check-ref-format]",
    });

    expect(payload.ok).toBe(false);
    expect(payload.result).toBeNull();
  });
});
