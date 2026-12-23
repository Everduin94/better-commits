import type { PullRequestError } from "../../pull-request-error";
import { JSON_SCHEMA_VERSION } from "../json-payload";
import type { TemplateSelection } from "./selection";
import type { PrField } from "./template";

type Comparison = { ref: string; sha: string; commit_count: number | null };

export type PrState = {
  type: string | null;
  type_source:
    "flag" | "stdin" | "branch_commits" | "head_commit" | "branch_name" | null;
  scope: string | null;
  ticket: string | null;
  head: string;
  head_sha: string | null;
  base: string | null;
  compare: Comparison | null;
  input: "better-commits" | null;
  values: Record<string, PrField["value"]>;
};

export type PrResult = {
  kind: "describe" | "plan" | "create";
  template: string | null;
  template_source: TemplateSelection["source"];
  templates?: string[];
  title: string;
  body: string | null;
  fields: PrField[];
  ready: boolean;
  missing: string[];
  warnings: string[];
  gh_argv: string[] | null;
  gh_cwd: string | null;
  created: boolean | null;
  url: string | null;
  number: number | null;
};

export type PullRequestPayload = {
  schema_version: number;
  tool: "better-pull-request";
  command: "pull-request";
  version: string;
  ok: boolean;
  dry_run: boolean;
  error: string | null;
  error_code: PullRequestError["code"] | null;
  state: PrState | null;
  result: PrResult | null;
};

export function build_pr_payload(
  version: string,
  dry_run: boolean,
  state: PrState | null = null,
  result: PrResult | null = null,
  error?: PullRequestError,
): PullRequestPayload {
  return {
    schema_version: JSON_SCHEMA_VERSION,
    tool: "better-pull-request",
    command: "pull-request",
    version,
    ok: !error,
    dry_run,
    error: error?.message ?? null,
    error_code: error?.code ?? null,
    state,
    result,
  };
}
