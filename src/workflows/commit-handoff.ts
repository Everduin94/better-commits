import { Effect } from "effect";
import { optional_current_branch } from "../git";
import type { RepoContext } from "../model";
import { commit_handoff } from "../utils/handoff";
import { infer_not_interactive } from "../utils/infer";
import type { BranchPayload } from "../utils/json-payload";
import { isolate_handoff } from "./outcome";
import { read_setup } from "./setup";

/**
 * After a checkout, read the branch and config that better-commits --json will
 * see there: the new worktree, or the same repo and Git options. Read-only: no
 * config is generated and the prompt cache isn't used.
 */
export const discover_commit_handoff = Effect.fnUntraced(function* (
  payload: BranchPayload,
  repo: RepoContext,
  home: string,
) {
  const worktree = payload.result?.worktree_path;
  const checkout = worktree ? { cwd: worktree, git_options: [] } : repo;
  const { config, repo: located } = yield* read_setup(
    { ...checkout, local_only: true },
    home,
    true,
  );
  const branch = yield* optional_current_branch(located);
  return commit_handoff(config, infer_not_interactive(config, branch));
}, isolate_handoff("better-commits"));
