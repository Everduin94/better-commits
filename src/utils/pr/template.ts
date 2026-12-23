import { comment_above, markdown_lines } from "./markdown";
import { infer_structure } from "./structure";

const BRACES = /(?<!\{)\{\{([^{}\r\n]*)\}\}(?!\})/g;
const TOKEN = /^[ \t]*([a-z][a-z0-9_]*)[ \t]*(\?[ \t]*)?$/;
const DESCRIPTION_LIMIT = 300;
const BUILTIN_FLAGS = {
  type: null,
  branch: null,
  head: null,
  base: null,
  scope: "--var-scope",
  ticket: "--var-ticket",
  description: "--var-description",
  subject: "--var-subject",
  body: "--var-body",
  closes: "--var-closes",
  breaking_title: "--var-breaking-title",
  breaking_body: "--var-breaking-body",
  deprecates_title: "--var-deprecates-title",
  deprecates_body: "--var-deprecates-body",
  custom_footer: "--var-custom-footer",
};

type Builtin = keyof typeof BUILTIN_FLAGS;
type FieldSource =
  | "flag"
  | "git"
  | "stdin"
  | "prompt"
  | "body"
  | "template"
  | "branch_commits"
  | "head_commit"
  | "branch_name";
type Answer = { value: string | null; source: FieldSource | null };
export type Builtins = Record<Builtin, Answer>;
type TextField = Answer & {
  name: string;
  flag: string | null;
  kind: "text";
  required: boolean;
  label?: string;
  // Plain text from the template comment right above the field.
  description?: string;
};
type ChecklistField = {
  name: string;
  flag: string;
  kind: "multiselect";
  required: false;
  label: string;
  description?: string;
  choices: string[];
  value: string[];
  source: FieldSource;
};
export type PrField = TextField | ChecklistField;
export type FieldPlacement = { at: number; field: PrField };
export type TemplateEdit = { start: number; end: number; render(): string };

export function is_builtin(name: string): name is Builtin {
  return Object.hasOwn(BUILTIN_FLAGS, name);
}

export function field_answer(
  value: string | null | undefined,
  source: FieldSource | null,
): Answer {
  return { value: value || null, source: value ? source : null };
}

export function parse_template(
  source: string,
  builtins: Builtins,
):
  | { fields: PrField[]; warnings: string[]; render(): string }
  | { error: string } {
  const tokens = new Map<
    string,
    {
      at: number;
      field: TextField;
      optional: boolean;
      descriptions: Set<string>;
    }
  >();
  const edits: TemplateEdit[] = [];
  const warnings = new Set<string>();
  const lines = markdown_lines(source);
  for (const [index, line] of lines.entries()) {
    const { raw, visible, start, inline } = line;
    for (const match of visible.matchAll(BRACES)) {
      const [token, text] = match;
      const parsed = TOKEN.exec(text);
      if (raw.slice(match.index, match.index + token.length) !== token)
        continue;
      const at = start + match.index;
      const end = at + token.length;
      if (source[at - 1] === "\\") {
        if (parsed) edits.push({ start: at - 1, end, render: () => token });
        continue;
      }
      if (!parsed) {
        if (
          !inline.some(([from, to]) => match.index >= from && match.index < to)
        ) {
          const suggestion = text.trim().toLowerCase().replaceAll("-", "_");
          const example = TOKEN.test(suggestion) ? ` ({{${suggestion}}})` : "";
          warnings.add(
            `${token} isn't a field: names are lowercase snake_case${example}.`,
          );
        }
        continue;
      }
      const [, name, marker] = parsed;
      let token_field = tokens.get(name);
      if (token_field && token_field.optional !== Boolean(marker))
        return {
          error: `Conflicting required and optional tokens for {{${name}}}.`,
        };
      if (!token_field) {
        const builtin = is_builtin(name);
        const answer = builtin ? builtins[name] : field_answer(null, null);
        const field: TextField = {
          name,
          flag: builtin
            ? BUILTIN_FLAGS[name]
            : `--var-${name.replaceAll("_", "-")}`,
          kind: "text",
          required: !builtin && !marker,
          ...answer,
        };
        token_field = {
          field,
          optional: Boolean(marker),
          at,
          descriptions: new Set(),
        };
        tokens.set(name, token_field);
      }
      const { field } = token_field;
      edits.push({ start: at, end, render: () => field.value ?? "" });
      if (line.comment || visible.trim() !== token) continue;
      const description = field_description(
        comment_above(source, lines, index),
      );
      if (description) token_field.descriptions.add(description);
    }
  }
  // A repeated field keeps its description only if every one matches.
  for (const { field, descriptions } of tokens.values()) {
    const [description] = descriptions;
    if (descriptions.size === 1) field.description = description;
  }

  const default_body = tokens.has("body") ? null : builtins.body.value;
  const structure = infer_structure(
    source,
    lines,
    builtins.ticket.value,
    default_body,
  );
  const fields = [...tokens.values(), ...structure.fields]
    .sort((a, b) => a.at - b.at)
    .map(({ field }) => field);
  const ordered = edits
    .concat(structure.edits)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  return {
    fields,
    warnings: [...warnings],
    render() {
      let cursor = 0;
      let body = "";
      for (const edit of ordered) {
        body += source.slice(cursor, edit.start) + edit.render();
        cursor = edit.end;
      }
      return body + source.slice(cursor);
    },
  };
}

// A comment holding a token is likely a commented-out field.
function field_description(comment: string | null) {
  if (comment === null || comment.includes("{{")) return null;
  const text = comment
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\p{Cc}/gu, "\uFFFD");
  const chars = Array.from(text);
  if (chars.length <= DESCRIPTION_LIMIT) return text;
  const cut = chars.slice(0, DESCRIPTION_LIMIT - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${space > cut.length / 2 ? cut.slice(0, space) : cut}…`;
}

export function rerun_field_flags(fields: PrField[]) {
  const flags: [string, string][] = [];
  for (const field of fields) {
    if (
      !field.flag ||
      (field.source !== "flag" &&
        field.source !== "prompt" &&
        field.source !== "body")
    )
      continue;
    if (fields.some((other) => other !== field && other.flag === field.flag))
      continue;
    const values =
      field.kind === "multiselect" && field.value.length
        ? field.value
        : [field.kind === "text" ? (field.value ?? "") : ""];
    for (const value of values) flags.push([field.flag, value]);
  }
  return flags;
}

export function apply_field_flags(
  fields: PrField[],
  flags: ReadonlyMap<string, readonly string[]>,
) {
  for (const [flag, values] of flags) {
    const matches = fields.filter((entry) => entry.flag === flag);
    if (!matches.length) {
      const name = flag.slice("--var-".length);
      if (
        flag.startsWith("--var-") &&
        is_builtin(name) &&
        BUILTIN_FLAGS[name] === null
      )
        return `${flag} is read-only. See --help for the static flags.`;
      return `Unknown flag ${flag} for the selected template. See --describe.`;
    }
    if (matches.length > 1)
      return `Ambiguous flag ${flag}. Rename one of the matching headings or checklist labels.`;
    const field = matches[0];
    if (field.kind === "multiselect") {
      const resolved = checklist_values(field, values);
      if (typeof resolved === "string") return resolved;
      field.value = resolved;
    } else field.value = values[0];
    field.source = "flag";
  }
}

function checklist_values(
  field: ChecklistField,
  values: readonly string[],
): string[] | string {
  if (values.length === 1 && values[0] === "") return [];
  const picked = new Set<string>();
  for (const value of values) {
    const matching = field.choices.filter(
      (choice) => choice.toLowerCase() === value.toLowerCase(),
    );
    if (matching.length !== 1 || picked.has(matching[0]))
      return `Invalid ${field.flag}: ${JSON.stringify(value)}. Use distinct exact labels from --describe.`;
    picked.add(matching[0]);
  }
  return field.choices.filter((choice) => picked.has(choice));
}

export function field_values(fields: PrField[]) {
  const values = new Map<string, PrField["value"]>();
  const ambiguous = new Set<string>();
  for (const field of fields) {
    if (values.has(field.name)) ambiguous.add(field.name);
    values.set(field.name, field.value);
  }
  for (const name of ambiguous) values.delete(name);
  return Object.fromEntries(values);
}
