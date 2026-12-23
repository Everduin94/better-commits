import type { ConfigData } from "../model";
import { get_commit_title_size } from "./commit-title-size";
import type { PrField } from "./pr/template";

/** One flag of the next command, spelled as it is passed on the command line. */
export type HandoffField = {
  flag: string;
  value?: string | string[];
  choices?: string[];
  repeatable?: boolean;
  requires?: string[];
  max_length?: number;
  description?: string;
};

export type Handoff = {
  command: "better-commits" | "better-pull-request";
  stdin?: "better-commits";
  error: string | null;
  inferred: HandoffField[];
  required: HandoffField[];
  optional: HandoffField[];
};

// Footer flags in the order the footer prompt offers them, with the flag each
// one needs before create_strict_commit_state accepts it.
const FOOTER_FLAGS = [
  ["closes", "--closes", "--ticket"],
  ["trailer", "--trailer"],
  ["breaking-change", "--breaking-title"],
  ["breaking-change", "--breaking-body", "--breaking-title"],
  ["deprecated", "--deprecates-title"],
  ["deprecated", "--deprecates-body", "--deprecates-title"],
  ["custom", "--custom-footer"],
] as const;

export function failed_handoff(
  command: Handoff["command"],
  error: string,
): Handoff {
  return { command, error, inferred: [], required: [], optional: [] };
}

/**
 * The better-commits flags for a checkout, given what better-commits --json
 * infers from its branch. Like create_strict_commit_state, only the title (and
 * the body with commit_body.required) is required.
 */
export function commit_handoff(
  config: ConfigData,
  inference: { type: string; scope: string; ticket: string },
): Handoff {
  const handoff: Handoff = {
    command: "better-commits",
    error: null,
    inferred: [],
    required: [],
    optional: [],
  };
  const add = (
    flag: string,
    value: string,
    offered: boolean,
    choices?: string[],
  ) => {
    const field: HandoffField = value ? { flag, value } : { flag };
    if (choices) field.choices = choices;
    if (value) handoff.inferred.push(field);
    else if (offered) handoff.optional.push(field);
  };
  const values = (options: { value: string }[]) =>
    options.map(({ value }) => value).filter(Boolean);
  const { commit_type, commit_scope } = config;
  add(
    "--type",
    inference.type,
    commit_type.enable,
    values(commit_type.options),
  );
  // Any scope passes with custom_scope, so there's no closed list.
  add(
    "--scope",
    inference.scope,
    commit_scope.enable,
    commit_scope.custom_scope ? undefined : values(commit_scope.options),
  );
  add("--ticket", inference.ticket, true);

  const prefix = get_commit_title_size(
    { ...inference, title: "" },
    { include_ticket: config.check_ticket.add_to_title },
  );
  handoff.required.push({
    flag: "--title",
    max_length: Math.max(0, config.commit_title.max_size - prefix),
  });
  if (config.commit_body.required) handoff.required.push({ flag: "--body" });
  else if (config.commit_body.enable) handoff.optional.push({ flag: "--body" });

  if (!config.commit_footer.enable) return handoff;
  for (const [option, flag, required] of FOOTER_FLAGS) {
    if (!config.commit_footer.options.includes(option)) continue;
    // An inferred ticket already satisfies --closes.
    const met = required === "--ticket" && Boolean(inference.ticket);
    handoff.optional.push(
      required && !met ? { flag, requires: [required] } : { flag },
    );
  }
  return handoff;
}

/**
 * The better-pull-request flags for the template a commit routes to. The
 * inferred values assume the same better-commits document on stdin.
 */
export function pr_handoff(
  fields: PrField[],
  title: string,
  type: string | null,
  base: string | null,
): Handoff {
  const handoff: Handoff = {
    command: "better-pull-request",
    stdin: "better-commits",
    error: null,
    inferred: [{ flag: "--title", value: title }],
    required: [],
    optional: [],
  };
  if (type) handoff.inferred.push({ flag: "--type", value: type });
  if (base) handoff.inferred.push({ flag: "--base", value: base });
  for (const field of fields) {
    // Like the prompts, leave out read-only fields, flags shared by two
    // fields and checklists with a repeated label.
    const { flag } = field;
    if (!flag || fields.some((other) => other !== field && other.flag === flag))
      continue;
    const entry: HandoffField = { flag };
    if (field.kind === "multiselect") {
      const labels = new Set(field.choices.map((c) => c.toLowerCase()));
      if (labels.size !== field.choices.length) continue;
      if (field.value.length) entry.value = field.value;
      entry.choices = field.choices;
      entry.repeatable = true;
    } else if (field.value?.trim()) entry.value = field.value;
    if (field.description) entry.description = field.description;
    if (entry.value) handoff.inferred.push(entry);
    else if (field.required) handoff.required.push(entry);
    else handoff.optional.push(entry);
  }
  return handoff;
}
