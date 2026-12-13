import { InferOutput } from "valibot";
import { BranchState, CommitState } from "../valibot-state";

export const JSON_SCHEMA_VERSION = 1;

type CommitStateOutput = InferOutput<typeof CommitState>;
type BranchStateOutput = InferOutput<typeof BranchState>;

type CommitResult = {
  message: string;
  git_command: string;
  committed: boolean;
  sha: string | null;
  branch: string | null;
  output: string;
};

export type BranchResult = {
  branch: string;
  checkout: "branch" | "worktree";
  worktree_path: string | null;
  created: boolean;
  git_command: string;
  output: string;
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
};

export type JsonPayload = CommitPayload | BranchPayload;

const EMPTY_COMMIT_RESULT: CommitResult = {
  message: "",
  git_command: "",
  committed: false,
  sha: null,
  branch: null,
  output: "",
};

const EMPTY_BRANCH_RESULT: BranchResult = {
  branch: "",
  checkout: "branch",
  worktree_path: null,
  created: false,
  git_command: "",
  output: "",
};

type CommitPayloadInput = {
  version: string;
  dry_run: boolean;
  state?: CommitStateOutput | null;
  result?: Partial<CommitResult> | null;
  error?: string | null;
};

export function build_commit_payload({
  version,
  dry_run,
  state = null,
  result = null,
  error = null,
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
  };
}

type BranchPayloadInput = {
  version: string;
  dry_run: boolean;
  state?: BranchStateOutput | null;
  result?: Partial<BranchResult> | null;
  error?: string | null;
};

export function build_branch_payload({
  version,
  dry_run,
  state = null,
  result = null,
  error = null,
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
  };
}
