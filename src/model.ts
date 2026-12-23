import type { Effect } from "effect";
import type { InferOutput } from "valibot";
import type { ActionError } from "./errors";
import type { BranchState, CommitState, Config } from "./valibot-state";

export type ConfigData = InferOutput<typeof Config>;
export type CommitData = InferOutput<typeof CommitState>;
export type BranchData = InferOutput<typeof BranchState>;
export type ConfigSource = "repository" | "global" | "none";

export type RepoContext = {
  readonly cwd: string;
  readonly git_options: readonly string[];
  readonly local_only?: boolean;
};

export type Invocation = {
  readonly cwd: Effect.Effect<string, ActionError>;
  readonly home: string;
  readonly package_json: string;
};

export type RunMode = {
  readonly json: boolean;
  readonly interactive: boolean;
  readonly dry_run: boolean;
};
