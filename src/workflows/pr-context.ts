import { Effect } from "effect";
import { git_status_message } from "../git";
import type { ConfigData, RepoContext } from "../model";
import { pr_error } from "../pull-request-error";
import { Commands } from "../services/commands";
import { binding_issue, type CommitInput } from "../utils/pr/commit-input";
import { parse_subject } from "../utils/pr/commit-message";
import { resolve_pr_context } from "../utils/pr/context";
import type { PrOptions } from "../utils/pr/options";

const git_text = Effect.fnUntraced(function* (
  repo: RepoContext,
  args: string[],
  missing = false,
) {
  const commands = yield* Commands;
  const output = yield* commands
    .git(repo, args)
    .pipe(
      Effect.mapError((error) =>
        pr_error("GIT_ERROR", `Could not run git ${args[0]}: ${error.message}`),
      ),
    );
  if (output.status === 1 && missing) return "";
  if (output.status !== 0)
    return yield* pr_error(
      "GIT_ERROR",
      `Could not run git ${args[0]}: ${output.stderr.trim() || git_status_message(output)}`,
    );
  if (output.stdout_truncated || !output.stdout_valid_utf8)
    return yield* pr_error(
      "GIT_ERROR",
      `Unusable output from git ${args[0]} (truncated or not UTF-8).`,
    );
  return output.stdout;
});

const ref_sha = (repo: RepoContext, ref: string) =>
  git_text(
    repo,
    ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`],
    true,
  ).pipe(Effect.map((sha) => sha.trim()));

const check_branch = Effect.fnUntraced(function* (
  repo: RepoContext,
  name: string,
  label: string,
) {
  const invalid = () =>
    pr_error("INVALID_ARGUMENT", `Invalid ${label} branch: ${name}`);
  if (name.startsWith("-") || !name || name === "HEAD") return yield* invalid();
  const commands = yield* Commands;
  const output = yield* commands
    .git(repo, ["check-ref-format", `refs/heads/${name}`])
    .pipe(Effect.mapError((error) => pr_error("GIT_ERROR", error.message)));
  if (output.status !== 0) return yield* invalid();
});

const compare_ref = Effect.fnUntraced(function* (
  repo: RepoContext,
  base: string,
) {
  const refs = base
    ? [`refs/remotes/origin/${base}`, `refs/heads/${base}`]
    : ["refs/remotes/origin/HEAD", "refs/heads/main", "refs/heads/master"];
  for (const ref of refs) {
    const sha = yield* ref_sha(repo, ref);
    if (!sha) continue;
    if (ref === "refs/remotes/origin/HEAD") {
      const target = yield* git_text(
        repo,
        ["symbolic-ref", "--quiet", ref],
        true,
      );
      return { ref: target.trim() || ref, sha };
    }
    return { ref, sha };
  }
  return null;
});

const read_range = Effect.fnUntraced(function* (
  repo: RepoContext,
  base: string,
  head: string,
  ticket: ConfigData["check_ticket"],
) {
  const log = yield* git_text(repo, [
    "log",
    "--first-parent",
    "--no-merges",
    "--max-count=101",
    "--no-show-signature",
    "--no-notes",
    "--no-color",
    "--encoding=UTF-8",
    "--format=format:%H%x00%s",
    "-z",
    `${base}..${head}`,
    "--",
  ]);
  const parts = log ? log.split("\0") : [];
  const count = parts.length / 2;
  if (!Number.isInteger(count))
    return yield* pr_error(
      "GIT_ERROR",
      "Git did not return complete commit records.",
    );
  if (count > 100) return { sha: "", count: null };
  for (let i = parts.length - 2; i >= 0; i -= 2) {
    if (parse_subject(parts[i + 1], ticket).type)
      return { sha: parts[i], count };
  }
  return { sha: "", count };
});

const incomplete_shallow_range = Effect.fnUntraced(function* (
  repo: RepoContext,
  base: string,
  head: string,
) {
  if (
    (yield* git_text(repo, ["rev-parse", "--is-shallow-repository"])).trim() !==
    "true"
  )
    return false;
  const merge_base = yield* git_text(repo, ["merge-base", base, head], true);
  if (!merge_base.trim()) return true;
  // Shallow boundaries appear as roots in Git's local graph.
  const boundary = yield* git_text(repo, [
    "rev-list",
    "--first-parent",
    "--max-parents=0",
    "--max-count=1",
    `${base}..${head}`,
    "--",
  ]);
  return Boolean(boundary.trim());
});

export const remote_branch_warning = Effect.fnUntraced(function* (
  repo: RepoContext,
  head: string,
) {
  const branch = head.slice(head.indexOf(":") + 1);
  const refs = yield* git_text(repo, [
    "for-each-ref",
    "--format=%(refname)",
    `refs/remotes/*/${branch}`,
  ]);
  if (!refs.split("\n").some((ref) => ref.endsWith(`/${branch}`)))
    return `No cached remote branch for ${head}; push it first if needed.`;
});

export const pr_context = Effect.fnUntraced(function* (
  repo: RepoContext,
  config: ConfigData,
  options: PrOptions,
  input: CommitInput | undefined,
) {
  const head_flag = options.values.get("head");
  const head =
    head_flag ??
    (yield* git_text(repo, ["branch", "--show-current"])).trimEnd();
  if (!head)
    return yield* pr_error(
      "GIT_ERROR",
      "Detached HEAD. Pass --head or check out a branch.",
    );
  const branch = head.slice(head.indexOf(":") + 1);
  if (head_flag) yield* check_branch(repo, branch, "--head");
  const base_flag = options.values.get("base");
  const base =
    base_flag ??
    (yield* git_text(
      repo,
      ["config", "--get", `branch.${branch}.gh-merge-base`],
      true,
    )).replace(/\r?\n$/, "");
  if (base)
    yield* check_branch(repo, base, base_flag ? "--base" : "gh-merge-base");

  const sha = yield* ref_sha(repo, `refs/heads/${branch}`);
  if (input) {
    const issue = binding_issue(input, branch, sha);
    if (issue) return yield* pr_error("INPUT_INVALID", issue);
  }
  const comparison = yield* compare_ref(repo, base);
  const incomplete =
    sha &&
    comparison &&
    (yield* incomplete_shallow_range(repo, comparison.sha, sha));
  const range =
    sha && comparison && !incomplete
      ? yield* read_range(repo, comparison.sha, sha, config.check_ticket)
      : null;
  const warnings: string[] = [];
  const message_label = input ? "the piped commit" : "the head commit";
  if (!sha) warnings.push(`No local commit for ${branch}.`);
  else if (!comparison)
    warnings.push(
      base
        ? `No local compare ref for ${base}; using ${message_label}.`
        : `No local compare ref; using ${message_label}.`,
    );
  else if (incomplete)
    warnings.push(
      `Shallow history doesn't reach ${comparison.ref}; using ${message_label}.`,
    );
  else if (range?.count === null)
    warnings.push(
      `More than 100 commits since ${comparison.ref}; using ${message_label}.`,
    );

  const representative = range?.sha || sha;
  const message =
    !input && representative
      ? yield* git_text(repo, [
          "show",
          "--no-patch",
          "--no-show-signature",
          "--no-notes",
          "--no-color",
          "--encoding=UTF-8",
          "--format=format:%B",
          representative,
          "--",
        ])
      : "";
  return resolve_pr_context(
    config,
    options,
    {
      branch,
      head,
      head_sha: sha || null,
      base: base || null,
      compare: comparison && {
        ...comparison,
        commit_count: range?.count ?? null,
      },
      message,
      message_source: range?.sha ? "branch_commits" : "head_commit",
      warnings,
    },
    input,
  );
});
