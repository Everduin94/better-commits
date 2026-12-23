import { to_definition_lines } from "../help";

const definitions = {
  "--dry-run": "Show the local plan (required for now)",
  "--type TYPE": "Override the inferred type",
  "--template PATH": "Use a discovered repo-relative template path",
  "--title TITLE": "Override the inferred PR title",
  "--base BRANCH": "Compare commits with this branch",
  "--json": "Output one JSON document; implies --no-interactive",
  "--no-interactive": "Do not prompt",
  "--interactive": "Use prompts on a terminal (default)",
  "-h, --help": "Show this help",
  "-v, --version": "Show the version",
};

export const PR_HELP = `better-pull-request [options]

Pick a GitHub pull request template from your commit type.

${to_definition_lines(definitions)}
`;
