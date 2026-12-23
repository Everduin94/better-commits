import { display_text } from "./help";

export type PrRequest = {
  title: string;
  head: string;
  base: string | null;
  draft: boolean;
  repo?: string;
};

export function build_gh_argv(request: PrRequest) {
  const argv = [
    "gh",
    "pr",
    "create",
    "--title",
    request.title,
    "--body-file",
    "-",
    "--head",
    request.head,
  ];
  if (request.base) argv.push("--base", request.base);
  if (request.draft) argv.push("--draft");
  if (request.repo) argv.push("--repo", request.repo);
  return argv;
}

export function format_pr_preview(
  request: PrRequest,
  template: string | null,
  body: string,
) {
  const destination = `${request.head} → ${request.base ?? "(repo default branch)"}${request.repo ? ` in ${request.repo}` : ""}`;
  return display_text(
    `${request.title}\n${destination}\nDraft: ${request.draft ? "Yes" : "No"}\nTemplate: ${template ?? "(none)"}\n\n${body}`,
  );
}

export function format_pr_rerun(
  request: PrRequest,
  type: string | null,
  template: string | null,
  field_flags: ReadonlyMap<string, string>,
) {
  const flags = [
    ["--title", request.title],
    ["--head", request.head],
  ];
  if (request.base) flags.push(["--base", request.base]);
  if (request.repo) flags.push(["--repo", request.repo]);
  if (type) flags.push(["--type", type]);
  if (template) flags.push(["--template", template]);
  flags.push(...field_flags);
  const quoted = flags.map(
    ([flag, value]) => `${flag}='${value.replaceAll("'", "'\\''")}'`,
  );
  return `better-pull-request ${quoted.join(" ")} ${request.draft ? "--draft" : "--no-draft"}`;
}
