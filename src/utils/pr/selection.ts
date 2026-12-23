export const PR_TYPE_PATTERN = /^[a-z][a-z0-9-]*$/;
export const TEMPLATE_STEM = "pull_request_template";
export const TEMPLATE_LOCATIONS = [".github", "", "docs"];
const TEMPLATE_FILE = /^(.+)\.(md|txt)$/i;

const ALIASES = [
  ["feat", "feature"],
  ["fix", "bug", "bugfix"],
  ["docs", "documentation"],
];

type Template = {
  path: string;
  stem: string;
  location: number;
  extension: string;
  is_default: boolean;
};

export type TemplateSelection = {
  path: string | null;
  source: "flag" | "config" | "type" | "alias" | "default" | "none" | "prompt";
};

export function is_template_path(path: string) {
  return (
    !/[\\:\r\n\0]/.test(path) &&
    TEMPLATE_FILE.test(path) &&
    path.split("/").every((part) => part && part !== "." && part !== "..")
  );
}

export function template_entry(
  name: string,
  prefix: string,
  location: number,
  is_default: boolean,
): Template[] {
  const match = TEMPLATE_FILE.exec(name.toLowerCase());
  if (!match || (is_default && match[1] !== TEMPLATE_STEM)) return [];
  return [
    {
      path: prefix + name,
      stem: match[1],
      location,
      extension: match[2],
      is_default,
    },
  ];
}

export function sort_templates(templates: Template[]): Template[] {
  return templates.toSorted(
    (a, b) =>
      a.location - b.location ||
      compare(a.extension, b.extension) ||
      compare(a.path.toLowerCase(), b.path.toLowerCase()) ||
      compare(a.path, b.path),
  );
}

function compare(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

export function select_template(
  templates: readonly Template[],
  type: string | null,
  mapping: Record<string, string>,
  override?: string,
): TemplateSelection | { error: string } {
  const mapped = type && Object.hasOwn(mapping, type) ? mapping[type] : null;
  const requested = override ?? mapped;
  if (requested !== null) {
    if (!templates.some(({ path }) => path === requested)) {
      const available = templates.map(({ path }) => path).join(", ");
      return {
        error: `Template not found: ${requested}. ${available ? `Use one of: ${available}` : "No templates found in this checkout."}`,
      };
    }
    return { path: requested, source: override ? "flag" : "config" };
  }
  const exact = templates.find((t) => !t.is_default && t.stem === type);
  if (exact) return { path: exact.path, source: "type" };
  const aliases = ALIASES.find((group) => type && group.includes(type));
  const alias = templates.find(
    (t) => !t.is_default && aliases?.includes(t.stem),
  );
  if (alias) return { path: alias.path, source: "alias" };
  const fallback = templates.find((t) => t.is_default);
  return fallback
    ? { path: fallback.path, source: "default" }
    : { path: null, source: "none" };
}

export function branch_type_options(options: { value: string }[]) {
  const names = [
    ...options.map(({ value }) => value.toLowerCase()),
    ...ALIASES.flat(),
  ];
  return [...new Set(names)]
    .filter((value) => PR_TYPE_PATTERN.test(value))
    .map((value) => ({ value }));
}

export function template_reason(
  selection: TemplateSelection,
  type: string | null,
) {
  const fallback = type ? `no "${type}" template` : "no type inferred";
  switch (selection.source) {
    case "default":
      return `Template ${selection.path} (${fallback}, using the default)`;
    case "none":
      return `No template (${fallback}, no default template)`;
    case "flag":
      return `Template ${selection.path} (--template)`;
    case "prompt":
      return `Template ${selection.path} (selected)`;
    case "config":
      return `Template ${selection.path} (configured for ${type})`;
    case "alias":
      return `Template ${selection.path} (alias for ${type})`;
    case "type":
      return `Template ${selection.path} (matches ${type})`;
  }
}
