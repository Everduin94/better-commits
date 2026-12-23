import type { ConfigData } from "../../model";
import {
  has_branch_segment,
  infer_scope_from_branch,
  infer_ticket_from_branch,
} from "../infer";
import { parse_subject, split_commit_message } from "./commit-message";
import type { PrOptions } from "./options";
import type { PrState } from "./output";
import { branch_type_options } from "./selection";
import { field_answer, type Builtins } from "./template";

export type LocalPrContext = {
  branch: string;
  head: string;
  head_sha: PrState["head_sha"];
  base: PrState["base"];
  compare: PrState["compare"];
  message: string;
  message_source: "head_commit" | "branch_commits";
  warnings: string[];
};

export function resolve_pr_context(
  config: ConfigData,
  options: PrOptions,
  local: LocalPrContext,
) {
  const { branch, message_source } = local;
  const { subject, body } = split_commit_message(local.message);
  const parsed = parse_subject(subject, config.check_ticket);
  const branch_type = config.commit_type.infer_type_from_branch
    ? branch_type_options(config.commit_type.options).find(({ value }) =>
        has_branch_segment(branch.toLowerCase(), value),
      )?.value
    : undefined;
  const scope =
    parsed.scope ||
    (config.commit_scope.enable && config.commit_scope.infer_scope_from_branch
      ? infer_scope_from_branch(branch, config.commit_scope.options)
      : "");
  const ticket =
    parsed.ticket ||
    (config.check_ticket.infer_ticket
      ? infer_ticket_from_branch(branch, config.check_ticket)
      : "");
  const type_flag = options.values.get("type")?.toLowerCase();
  const type = type_flag || parsed.type || branch_type || null;
  let type_source: PrState["type_source"] = null;
  if (type_flag) type_source = "flag";
  else if (parsed.type) type_source = message_source;
  else if (branch_type) type_source = "branch_name";
  const warnings = [...local.warnings];
  if (type && branch_type && type !== branch_type && !type_flag)
    warnings.push(
      `Branch name suggests "${branch_type}" but the selected type is "${type}". Check --base and --type.`,
    );

  const head_source = options.values.has("head") ? "flag" : "git";
  const builtins: Builtins = {
    type: field_answer(type, type_source),
    branch: field_answer(branch, head_source),
    head: field_answer(local.head, head_source),
    base: field_answer(local.base, options.values.has("base") ? "flag" : "git"),
    scope: field_answer(scope, parsed.scope ? message_source : "branch_name"),
    ticket: field_answer(
      ticket,
      parsed.ticket ? message_source : "branch_name",
    ),
    subject: field_answer(subject, message_source),
    description: field_answer(parsed.description, message_source),
    body: field_answer(body, message_source),
  };
  const state: PrState = {
    type,
    type_source,
    scope: scope || null,
    ticket: ticket || null,
    head: local.head,
    head_sha: local.head_sha,
    base: local.base,
    compare: local.compare,
    values: {},
  };
  const title =
    options.values.get("title") ?? (subject.trim() ? subject : branch);
  return { state, title, builtins, warnings };
}
