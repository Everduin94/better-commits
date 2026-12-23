import { to_definition_lines } from "../help";
import type { PrResult, PrState } from "./output";
import { template_reason, type TemplateSelection } from "./selection";

const definitions = {
  "--dry-run": "Show the local plan without calling gh",
  "--describe": "List templates and fields (also --json)",
  "--var-NAME VALUE": "Fill a field in the selected template; see --describe",
  "--section-NAME TEXT": "Fill a section with comment-only guidance",
  "--check-NAME LABEL": "Select an exact label (repeatable; = clears)",
  "--type TYPE": "Override the inferred type",
  "--template PATH": "Use a discovered repo-relative template path",
  "--title TITLE": "Override the inferred PR title",
  "--base BRANCH": "Set the target branch and compare against it",
  "--head [OWNER:]BRANCH": "Set the head branch (default: current branch)",
  "--repo [HOST/]OWNER/REPO": "Set the GitHub repository",
  "--draft / --no-draft": "Override the configured draft setting",
  "--json": "Output one JSON document; implies --no-interactive",
  "--no-stdin": "Ignore redirected or piped commit JSON",
  "--no-interactive": "Create without prompting",
  "--interactive": "Use prompts on a terminal (default)",
  "-h, --help": "Show this help",
  "-v, --version": "Show the version",
};

export const PR_HELP = `better-pull-request [options]

Create a GitHub pull request using the template for your commit type.
Preview with --json --dry-run. Push the head branch yourself before creating.

${to_definition_lines(definitions)}

  better-commits --json ... | better-pull-request --json --dry-run
`;

const TYPE_SOURCES = {
  flag: "from --type",
  stdin: "from piped commit",
  branch_commits: "from commits",
  head_commit: "from head commit",
  branch_name: "from branch name",
};

export function format_pr_inference(
  state: PrState,
  selection: TemplateSelection,
  warnings: string[],
) {
  const type =
    state.type && state.type_source
      ? `Type ${state.type} (${TYPE_SOURCES[state.type_source]})`
      : "No type inferred";
  const parts = [type, template_reason(selection, state.type)];
  const count = state.compare?.commit_count;
  if (state.compare && count != null) {
    const ref = state.compare.ref.replace(/^refs\/(?:heads|remotes)\//, "");
    parts.push(`${count} ${count === 1 ? "commit" : "commits"} since ${ref}`);
  }
  const summary = parts.join("; ");
  return display_text(
    warnings.length ? `${summary}. ${warnings.join(" ")}` : summary,
  );
}

export function format_pr_fields(result: PrResult): string {
  const fields = result.fields.map((field) => {
    const value =
      field.value === null ? "" : ` = ${JSON.stringify(field.value)}`;
    const help =
      field.flag === null
        ? "read-only"
        : field.required
          ? "required"
          : "optional";
    const description = field.description ? `\n    ${field.description}` : "";
    const choices =
      field.kind === "multiselect"
        ? `\n    Labels: ${field.choices.map((choice) => JSON.stringify(choice)).join(", ")}`
        : "";
    return `  ${field.flag ?? field.name} (${help})${value}${description}${choices}`;
  });
  return display_text(
    [
      `Selected: ${result.template ?? "(none)"} (${result.template_source})`,
      "Templates:",
      ...(result.templates ?? []).map((path) => `  ${path}`),
      "Fields:",
      ...fields,
    ].join("\n"),
  );
}

export function display_text(value: string) {
  return value
    .replaceAll("\r\n", "\n")
    .replace(/\p{Cc}/gu, (char) =>
      char === "\n" || char === "\t" ? char : "�",
    );
}
