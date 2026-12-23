import type { ConfigData } from "../model";
import { CUSTOM_SCOPE_KEY } from "../valibot-consts";

type PrependHashtag = "Never" | "Always" | "Prompt";
const TICKET_PATTERNS = [
  /^([A-Z]+-[A-Za-z\d[\]]+)_/,
  /\/([A-Z]+-[A-Za-z\d[\]]+)_/,
  /\/(\w+-\d+)/,
  /\/(\d+)/,
  /^(\w+-\d+)/,
  /^(\d+)/,
];

export function infer_not_interactive(config: ConfigData, branch: string) {
  return {
    ticket: config.check_ticket.infer_ticket
      ? infer_ticket_from_branch(branch, config.check_ticket)
      : "",
    type: infer_type_from_branch(branch, config.commit_type.options),
    scope:
      config.commit_scope.enable && config.commit_scope.infer_scope_from_branch
        ? infer_scope_from_branch(branch, config.commit_scope.options)
        : "",
  };
}

export function infer_ticket_from_branch(
  branch: string,
  options: { append_hashtag: boolean; prepend_hashtag: PrependHashtag },
): string {
  for (const pattern of TICKET_PATTERNS) {
    const ticket = branch.match(pattern)?.[1];
    if (ticket)
      return options.append_hashtag || options.prepend_hashtag === "Always"
        ? `#${ticket}`
        : ticket;
  }
  return "";
}

export function infer_type_from_branch(
  branch: string,
  options: { value: string }[],
): string {
  if (!branch) return "";
  const found = options.find(({ value }) => {
    const type = escape_regexp(value);
    return new RegExp(`^${type}-|-${type}-|${type}/`).test(branch);
  });
  return found?.value ?? "";
}

function escape_regexp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function has_branch_segment(branch: string, value: string): boolean {
  return (
    !!value &&
    new RegExp(`(?:^|[/_-])${escape_regexp(value)}(?=$|[/_-])`).test(branch)
  );
}

export function infer_scope_from_branch(
  branch: string,
  options: { value: string }[],
): string {
  const scopes = options
    .map((option) => option.value)
    .filter((scope) => scope && scope !== CUSTOM_SCOPE_KEY)
    .sort((a, b) => b.length - a.length);
  return scopes.find((scope) => has_branch_segment(branch, scope)) ?? "";
}
