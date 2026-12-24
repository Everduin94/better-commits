import { InferOutput } from "valibot";
import { BranchState, CommitState } from "../valibot-state";
import type { Handoff } from "./handoff";
import type { CommitPreview } from "./preview/render";

export const JSON_SCHEMA_VERSION = 1;

type CommitStateOutput = InferOutput<typeof CommitState>;
type BranchStateOutput = InferOutput<typeof BranchState>;

type GitResult = {
  git_command: string;
  git_argv: string[];
  git_cwd: string;
  output: string;
  stderr: string;
  output_truncated: boolean;
  stderr_truncated: boolean;
};

export type CommitResult = GitResult & {
  message: string | null;
  planned_message: string;
  /** planned_message styled by the configured theme, with ANSI colors. */
  preview: CommitPreview | null;
  committed: boolean;
  sha: string | null;
  branch: string | null;
};

export type BranchResult = GitResult & {
  branch: string;
  checkout: "branch" | "worktree";
  worktree_path: string | null;
  created: boolean | null;
  would_create_branch: boolean;
  worktree_created: boolean | null;
};

export type CommitPayload = {
  schema_version: number;
  tool: "better-commits";
  command: "commit";
  version: string;
  ok: boolean;
  dry_run: boolean;
  error: string | null;
  state: CommitStateOutput | null;
  result: CommitResult | null;
  handoff: Handoff | null;
};

export type BranchPayload = {
  schema_version: number;
  tool: "better-branch";
  command: "branch";
  version: string;
  ok: boolean;
  dry_run: boolean;
  error: string | null;
  state: BranchStateOutput | null;
  result: BranchResult | null;
  handoff: Handoff | null;
};

export type JsonPayload = CommitPayload | BranchPayload;

const EMPTY_GIT_RESULT: GitResult = {
  git_command: "",
  git_argv: [],
  git_cwd: "",
  output: "",
  stderr: "",
  output_truncated: false,
  stderr_truncated: false,
};

const EMPTY_COMMIT_RESULT: CommitResult = {
  ...EMPTY_GIT_RESULT,
  message: null,
  planned_message: "",
  preview: null,
  committed: false,
  sha: null,
  branch: null,
};

const EMPTY_BRANCH_RESULT: BranchResult = {
  ...EMPTY_GIT_RESULT,
  branch: "",
  checkout: "branch",
  worktree_path: null,
  created: false,
  would_create_branch: false,
  worktree_created: false,
};

type CommitPayloadInput = {
  version: string;
  dry_run: boolean;
  state?: CommitStateOutput | null;
  result?: Partial<CommitResult> | null;
  error?: string | null;
  handoff?: Handoff | null;
};

export function build_commit_payload({
  version,
  dry_run,
  state = null,
  result = null,
  error = null,
  handoff = null,
}: CommitPayloadInput): CommitPayload {
  return {
    schema_version: JSON_SCHEMA_VERSION,
    tool: "better-commits",
    command: "commit",
    version,
    ok: error === null,
    dry_run,
    error,
    state,
    result: result === null ? null : { ...EMPTY_COMMIT_RESULT, ...result },
    handoff,
  };
}

type BranchPayloadInput = {
  version: string;
  dry_run: boolean;
  state?: BranchStateOutput | null;
  result?: Partial<BranchResult> | null;
  error?: string | null;
  handoff?: Handoff | null;
};

export function build_branch_payload({
  version,
  dry_run,
  state = null,
  result = null,
  error = null,
  handoff = null,
}: BranchPayloadInput): BranchPayload {
  return {
    schema_version: JSON_SCHEMA_VERSION,
    tool: "better-branch",
    command: "branch",
    version,
    ok: error === null,
    dry_run,
    error,
    state,
    result: result === null ? null : { ...EMPTY_BRANCH_RESULT, ...result },
    handoff,
  };
}
