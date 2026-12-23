import { isAbsolute, parse, resolve, sep } from "node:path";
import { Effect } from "effect";
import { action_error } from "./errors";
import type { RepoContext } from "./model";
import { Commands, type CommandOutput } from "./services/commands";
import { Terminal } from "./services/terminal";

/** Explicit --git-dir / --work-tree flags are relative to the caller, not the repo. */
export function invocation_repo(
  cwd: string,
  options: readonly string[],
): RepoContext {
  return {
    cwd,
    git_options: options.map((option) => {
      const separator = option.indexOf("=") + 1;
      return (
        option.slice(0, separator) + anchor_path(cwd, option.slice(separator))
      );
    }),
  };
}

/** The filesystem must follow symlinks before evaluating any subsequent `..`. */
export function anchor_path(cwd: string, path: string): string {
  const { root } = parse(path);
  if (isAbsolute(path)) {
    // A Windows path beginning with a single separator still needs a drive.
    return sep === "\\" && root.length === 1
      ? resolve(cwd, root).slice(0, -1) + path
      : path;
  }
  // For a drive-relative Windows path, resolve only the drive notation.
  const base = root ? resolve(cwd, root) : cwd;
  return `${base}${base.endsWith(sep) ? "" : sep}${path.slice(root.length)}`;
}

export const locate_repo = Effect.fnUntraced(function* (
  invocation: RepoContext,
  require_worktree = false,
) {
  const commands = yield* Commands;
  const output = yield* commands
    .git(invocation, ["rev-parse", "--show-toplevel"])
    .pipe(Effect.catchTag("CommandError", () => Effect.succeed(null)));
  if (
    output?.status === 0 &&
    !output.stdout_truncated &&
    output.stdout_valid_utf8
  ) {
    const root = output.stdout.replace(/\n$/, "");
    if (root) return { ...invocation, cwd: root };
  }

  if (require_worktree)
    return yield* action_error(
      `Could not find a Git worktree at ${invocation.cwd}: ${output?.stderr.trim() || "not a worktree"}`,
    );

  // Bare repositories have no top-level worktree. Help and init also support
  // falling back to the invoking directory outside a repo.
  const terminal = yield* Terminal;
  yield* terminal.log(
    "warn",
    "Could not find git root. If in a --bare repository, ignore this warning.",
  );
  return invocation;
});

/** Inference/help can proceed without a branch (detached HEAD or failed lookup). */
export const optional_current_branch = Effect.fnUntraced(function* (
  repo: RepoContext,
) {
  const commands = yield* Commands;
  const output = yield* commands
    .git(repo, ["branch", "--show-current"])
    .pipe(Effect.catchTag("CommandError", () => Effect.succeed(null)));
  return output?.status === 0 && !output.stdout_truncated
    ? output.stdout.trim()
    : "";
});

export function git_status_message(output: CommandOutput): string {
  return output.signal
    ? `Git was terminated by ${output.signal}`
    : `Git exited with status ${output.status}`;
}

export function git_result_output(output: CommandOutput) {
  return {
    output: output.stdout.trim(),
    stderr: output.stderr.trim(),
    output_truncated: output.stdout_truncated,
    stderr_truncated: output.stderr_truncated,
  };
}

export const relay_git_stderr = Effect.fnUntraced(function* (
  output: CommandOutput,
) {
  const terminal = yield* Terminal;
  if (output.stderr) yield* terminal.diagnostic(output.stderr);
  if (output.stderr_truncated) {
    yield* terminal.diagnostic(
      "\n[Git stderr exceeded 1 MiB and was truncated]\n",
    );
  }
});

const NO_STAGED_CHANGES =
  'no changes added to commit (use "git add" and/or "git commit -a")';

export const ensure_staged_changes = Effect.fnUntraced(function* (
  repo: RepoContext,
) {
  const commands = yield* Commands;
  const staged = yield* commands
    .git(repo, ["diff", "--cached", "--quiet", "--ignore-submodules=none"])
    .pipe(
      Effect.mapError((error) =>
        action_error(`Failed to check staged changes: ${error.message}`, 0),
      ),
    );
  if (staged.status === 0) return yield* action_error(NO_STAGED_CHANGES, 0);
  if (staged.status !== 1) {
    yield* relay_git_stderr(staged);
    return yield* action_error(
      `Failed to check staged changes: ${git_status_message(staged)}`,
      0,
    );
  }
});

const PORCELAIN_STATES = new Set(["M", "T", "R", "D", "A", "C"]);

export type StatusFile = { path: string; renamed_from?: string };
export type GitStatus = { index: StatusFile[]; work_tree: StatusFile[] };

export const git_status = Effect.fnUntraced(function* (repo: RepoContext) {
  const commands = yield* Commands;
  const output = yield* commands
    .git(repo, ["status", "--porcelain=v1", "-z"])
    .pipe(
      Effect.mapError((error) =>
        action_error(`Failed to git status: ${error.message}`, 0),
      ),
    );
  if (output.status !== 0) {
    const detail = output.stderr.trim() || git_status_message(output);
    return yield* action_error(`Failed to git status: ${detail}`, 0);
  }
  if (output.stdout_truncated || !output.stdout_valid_utf8) {
    return yield* action_error(
      "Failed to git status: output was truncated or contained non-UTF-8 filenames; stage changes with Git directly",
      0,
    );
  }
  const status = parse_status(output.stdout);
  if (!status)
    return yield* action_error(
      "Failed to git status: malformed porcelain output",
      0,
    );
  return status;
});

function parse_status(output: string): GitStatus | null {
  const index: StatusFile[] = [];
  const work_tree: StatusFile[] = [];
  const entries = output.split("\0");
  if (entries.pop() !== "") return null;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.length < 4 || entry[2] !== " ") return null;
    const [staged, unstaged] = entry;
    const path = entry.slice(3);
    let renamed_from: string | undefined;
    if (
      staged === "R" ||
      staged === "C" ||
      unstaged === "R" ||
      unstaged === "C"
    ) {
      renamed_from = entries[++i];
      if (!renamed_from) return null;
    }
    if (PORCELAIN_STATES.has(staged)) index.push({ path, renamed_from });
    if (staged === "?" || PORCELAIN_STATES.has(unstaged)) {
      // Only an unstaged rename can require staging removal of the old path.
      work_tree.push(unstaged === "R" ? { path, renamed_from } : { path });
    }
  }
  return { index, work_tree };
}

export const git_add = Effect.fnUntraced(function* (
  repo: RepoContext,
  files: readonly StatusFile[],
) {
  if (!files.length) return;
  const commands = yield* Commands;
  const terminal = yield* Terminal;
  const paths = new Set<string>();
  for (const file of files) {
    paths.add(file.path);
    if (file.renamed_from) paths.add(file.renamed_from);
  }
  const output = yield* commands
    .git(repo, ["--literal-pathspecs", "add", "--", ...paths])
    .pipe(
      Effect.mapError((error) =>
        action_error(`Failed to stage changes: ${error.message}`),
      ),
    );
  if (output.status !== 0) {
    yield* relay_git_stderr(output);
    // A failed add may leave previously staged changes; don't commit a subset.
    return yield* action_error(
      `Failed to stage changes: ${git_status_message(output)}`,
    );
  }
  yield* terminal.log("success", "Changes successfully staged");
});
