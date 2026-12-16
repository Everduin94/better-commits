import color from "picocolors";
import type { ConfigData, ConfigSource } from "./model";
import { format_branch_inference, to_definition_lines } from "./utils/help";

const CLI_FLAG_DEFINITIONS = {
  "--interactive": "Run in interactive prompt mode (default behavior).",
  "--dry-run": "Print branch commands without creating a branch or worktree.",
  "--json":
    "Print one JSON document instead of prompts (implies --no-interactive).",
  "--help": "Show help information and exit.",
};

const BRANCH_FLAG_DEFINITIONS = {
  "--user": "Set branch username segment.",
  "--type": "Set branch type (for example feat, fix, docs).",
  "--scope": "Set branch scope segment.",
  "--description": "Set branch description segment.",
  "--ticket": "Set branch ticket/issue segment.",
  "--branch-version": "Set branch version segment.",
  "--checkout": "Choose branch or worktree checkout mode.",
};

const GIT_FLAG_DEFINITIONS = {
  "--git-dir": "Set the path to the .git directory.",
  "--work-tree": "Set the path to the working tree root.",
};

export function format_branch_help(
  config: ConfigData,
  config_source: ConfigSource,
  version: string,
  branch: string,
): string {
  const types = config.commit_type.options
    .map((option) => option.value)
    .join(", ")
    .trim();
  const scopes = config.commit_scope.options
    .map((option) => option.value)
    .join(", ")
    .trim();
  const cli_flags = to_definition_lines(CLI_FLAG_DEFINITIONS);
  const git_flags = to_definition_lines(GIT_FLAG_DEFINITIONS);
  const branch_flags_help = to_definition_lines(BRANCH_FLAG_DEFINITIONS);

  return `
${color.green(" better-branch")} ${color.gray("v" + version)}

${color.gray("BRANCH")} 
 ${format_branch_inference(config, branch)}

${color.gray("CONFIGURATION")} 
 ${config_source}

${color.gray("Types")} 
 ${types}

${color.gray("Scopes")} 
 ${scopes}

${color.gray("CLI FLAGS")} 
${cli_flags}

${color.gray("Branch Flags")} 
${branch_flags_help}

${color.gray("Git Flags (Advanced)")} 
${git_flags}

`;
}
