export const GIT_OPTIONS = ["git-dir", "work-tree"] as const;
export const BOOLEAN_FLAGS = [
  "interactive",
  "dry-run",
  "json",
  "help",
  "version",
] as const;

export type CommandFlags = {
  help: boolean;
  version: boolean;
  git_options: string[];
  interactive: boolean;
  interactive_requested: boolean;
  dry_run: boolean;
  json: boolean;
};

export function get_git_options(
  git_dir: string | undefined,
  work_tree: string | undefined,
): string[] {
  const options: string[] = [];
  if (git_dir) options.push(`--git-dir=${git_dir}`);
  if (work_tree) options.push(`--work-tree=${work_tree}`);
  return options;
}
