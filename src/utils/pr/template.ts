import { markdown_lines } from "./markdown";

const BRACES = /(?<!\{)\{\{([^{}\r\n]*)\}\}(?!\})/g;
const TOKEN = /^[ \t]*([a-z][a-z0-9_]*)[ \t]*(\?[ \t]*)?$/;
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
  | "branch_commits"
  | "head_commit"
  | "branch_name";
type Answer = { value: string | null; source: FieldSource | null };
export type Builtins = Record<Builtin, Answer>;
export type PrField = Answer & {
  name: string;
  flag: string | null;
  kind: "text";
  required: boolean;
};

type Edit = {
  start: number;
  end: number;
  render: (values: ReadonlyMap<string, string | null>) => string;
};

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
  | {
      fields: PrField[];
      warnings: string[];
      render(answers: PrField[]): string;
    }
  | { error: string } {
  const fields = new Map<string, PrField>();
  const optional = new Map<string, boolean>();
  const edits: Edit[] = [];
  const warnings = new Set<string>();
  for (const { raw, visible, start, inline } of markdown_lines(source)) {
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
      if (optional.has(name) && optional.get(name) !== Boolean(marker))
        return {
          error: `Conflicting required and optional tokens for {{${name}}}.`,
        };
      if (!fields.has(name)) {
        optional.set(name, Boolean(marker));
        const builtin = is_builtin(name);
        const answer = builtin ? builtins[name] : field_answer(null, null);
        fields.set(name, {
          name,
          flag: builtin
            ? BUILTIN_FLAGS[name]
            : `--var-${name.replaceAll("_", "-")}`,
          kind: "text",
          required: !builtin && !marker,
          ...answer,
        });
      }
      edits.push({
        start: at,
        end,
        render: (values) => values.get(name) ?? "",
      });
    }
  }

  return {
    fields: [...fields.values()],
    warnings: [...warnings],
    render(answers: PrField[]) {
      const values = new Map(answers.map(({ name, value }) => [name, value]));
      let cursor = 0;
      let body = "";
      for (const edit of edits) {
        body += source.slice(cursor, edit.start) + edit.render(values);
        cursor = edit.end;
      }
      return body + source.slice(cursor);
    },
  };
}

export function rerun_field_flags(fields: PrField[]) {
  const flags: [string, string][] = [];
  for (const field of fields) {
    if (field.flag && (field.source === "flag" || field.source === "prompt"))
      flags.push([field.flag, field.value ?? ""]);
  }
  return flags;
}

export function apply_field_flags(
  fields: PrField[],
  flags: ReadonlyMap<string, string>,
) {
  for (const [flag, value] of flags) {
    const field = fields.find((entry) => entry.flag === flag);
    if (!field) {
      const name = flag.slice("--var-".length);
      if (is_builtin(name) && BUILTIN_FLAGS[name] === null)
        return `${flag} is read-only. See --help for the static flags.`;
      return `Unknown flag ${flag} for the selected template. See --describe.`;
    }
    field.value = value;
    field.source = "flag";
  }
}
