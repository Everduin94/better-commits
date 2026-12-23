import { Effect } from "effect";
import type { RepoContext } from "../model";
import { pr_error } from "../pull-request-error";
import { pr_handoff } from "../utils/handoff";
import type { CommitPayload } from "../utils/json-payload";
import { parse_pr_document } from "../utils/pr/commit-input";
import { parse_pr_options } from "../utils/pr/options";
import { isolate_handoff } from "./outcome";
import { pr_context } from "./pr-context";
import { match_pr_template, read_pr_template } from "./pr-templates";
import { read_setup } from "./setup";

const NO_FLAGS = parse_pr_options([]);

/**
 * Plan better-pull-request as if this commit document were piped to it: the
 * same input check, Git context, template and fields. Reads local state only;
 * it doesn't call gh.
 */
export const discover_pr_handoff = Effect.fnUntraced(function* (
  payload: CommitPayload,
  repo: RepoContext,
  home: string,
) {
  const parsed = parse_pr_document(payload, false);
  if ("error" in parsed) return yield* pr_error("INPUT_INVALID", parsed.error);
  const checkout = { cwd: repo.cwd, git_options: [], local_only: true };
  const { config, repo: located } = yield* read_setup(checkout, home, true);
  const { state, title, builtins } = yield* pr_context(
    located,
    config,
    NO_FLAGS,
    parsed.input,
  );
  const { selected } = yield* match_pr_template(
    located.cwd,
    state.type,
    config,
    undefined,
  );
  const { fields } = yield* read_pr_template(located.cwd, selected, builtins);
  return pr_handoff(fields, title, state.type, state.base);
}, isolate_handoff("better-pull-request"));
