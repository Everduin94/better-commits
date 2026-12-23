import color from "picocolors";
import type { ConfigData, ConfigSource } from "./model";
import { format_branch_inference, to_definition_lines } from "./utils/help";

const ADDITIONAL_COMMAND_DEFINITIONS = {
  "better-branch": "Create a branch or worktree from a guided prompt flow.",
  "better-pull-request": "Pick a pull request template for your commit type.",
  "better-commits-init":
    "Create a .better-commits.jsonc config in this repository.",
};

const CLI_FLAG_DEFINITIONS = {
  "--no-interactive": "Run without tui prompts.",
  "--dry-run": "Print the commit command without creating a commit.",
  "--json":
    "Print one JSON document instead of prompts (implies --no-interactive).",
  "--help": "Show help information and exit.",
};

const COMMIT_FLAG_DEFINITIONS = {
  "--type": "Set commit type (can be inferred from branch).",
  "--scope": "Set commit scope (can be inferred from branch).",
  "--title": "Set commit title/description.",
  "--body": "Set commit body text.",
  "--ticket": "Set ticket / issue (can be inferred from branch).",
  "--closes": "Set closes footer (true/false).",
  "--trailer": "Set trailer footer value.",
  "--breaking-title": "Set breaking-change title footer.",
  "--breaking-body": "Set breaking-change body footer.",
  "--deprecates-title": "Set deprecates footer title text.",
  "--deprecates-body": "Set deprecates footer body text.",
  "--custom-footer": "Set a custom footer line.",
};

const GIT_FLAG_DEFINITIONS = {
  "--git-dir": "Set the path to the .git directory.",
  "--work-tree": "Set the path to the working tree root.",
};

export function format_help(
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
  const commit_flags = to_definition_lines(COMMIT_FLAG_DEFINITIONS);
  const additional_commands = to_definition_lines(
    ADDITIONAL_COMMAND_DEFINITIONS,
  );

  return `
${color.green(" better-commits")} ${color.gray("v" + version)}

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

${color.gray("Commit Flags")} 
${commit_flags}

${color.gray("Git Flags (Advanced)")} 
${git_flags}

${color.gray("ADDITIONAL COMMANDS")} 
${additional_commands}

`;
}
