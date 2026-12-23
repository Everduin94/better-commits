import * as v from "valibot";
import { CommitState } from "../../valibot-state";
import { JSON_SCHEMA_VERSION } from "../json-payload";
import { split_commit_message } from "./commit-message";

const Envelope = v.object({
  schema_version: v.literal(JSON_SCHEMA_VERSION),
  tool: v.literal("better-commits"),
  command: v.literal("commit"),
  version: v.string(),
  ok: v.boolean(),
  error: v.nullable(v.string()),
  dry_run: v.boolean(),
  state: v.unknown(),
  result: v.unknown(),
});
const CommitResult = v.object({
  committed: v.boolean(),
  branch: v.nullable(v.string()),
  sha: v.nullable(
    v.pipe(v.string(), v.regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)),
  ),
  message: v.nullable(v.string()),
  planned_message: v.string(),
});
const State = v.unwrap(CommitState);
const INVALID =
  "Expected one v1 better-commits --json commit document on stdin (use --no-stdin for ad hoc).";

export type CommitInput = {
  dry_run: boolean;
  branch: string | null;
  sha: string | null;
  message: string;
  planned_subject: string;
  state: v.InferOutput<typeof State>;
};

export function parse_pr_input(
  text: string,
  dry_run: boolean,
): { input: CommitInput } | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { error: INVALID };
  }
  return parse_pr_document(value, dry_run);
}

/** Validate a parsed document; the commit handoff checks its own the same way. */
export function parse_pr_document(
  value: unknown,
  dry_run: boolean,
): { input: CommitInput } | { error: string } {
  const envelope = v.safeParse(Envelope, value);
  if (!envelope.success) return { error: INVALID };
  const doc = envelope.output;
  if (!doc.ok)
    return {
      error: `Upstream better-commits failed${doc.error ? `: ${doc.error}` : "."}`,
    };
  if (doc.dry_run && !dry_run)
    return {
      error: "Cannot create from a dry-run commit document. Use --dry-run.",
    };
  const state = v.safeParse(State, doc.state);
  const result = v.safeParse(CommitResult, doc.result);
  if (!state.success || !result.success || doc.error !== null)
    return { error: INVALID };
  const { branch, sha, committed, message, planned_message } = result.output;
  const consistent = doc.dry_run
    ? !committed && sha === null && message === null
    : committed && sha !== null;
  const content = doc.dry_run ? planned_message : message;
  if (!consistent || !content?.trim() || content.includes("\0"))
    return { error: INVALID };
  return {
    input: {
      dry_run: doc.dry_run,
      branch,
      sha,
      message: content,
      planned_subject: split_commit_message(planned_message).subject,
      state: state.output,
    },
  };
}

export function binding_issue(
  input: CommitInput,
  branch: string,
  sha: string,
): string | undefined {
  if (input.branch !== branch)
    return `Stdin is for branch ${input.branch ?? "(detached)"}, not ${branch}.`;
  if (!input.dry_run && input.sha !== sha)
    return "Stdin commit SHA is not the selected local head. Use current commit data or --no-stdin.";
}
