import { is_template_path, PR_TYPE_PATTERN } from "./selection";

const BOOLEAN_FLAGS = [
  "help",
  "version",
  "json",
  "interactive",
  "no-interactive",
  "dry-run",
  "draft",
  "no-draft",
  "describe",
  "no-stdin",
] as const;
const VALUE_FLAGS = [
  "type",
  "template",
  "title",
  "base",
  "head",
  "repo",
] as const;

type BooleanFlag = (typeof BOOLEAN_FLAGS)[number];
type ValueFlag = (typeof VALUE_FLAGS)[number];

export type PrOptions = {
  flags: ReadonlySet<BooleanFlag>;
  values: ReadonlyMap<ValueFlag, string>;
  fields: ReadonlyMap<string, readonly string[]>;
  error?: string;
};

export function parse_pr_options(argv: readonly string[]): PrOptions {
  const flags = new Set<BooleanFlag>();
  const values = new Map<ValueFlag, string>();
  const fields = new Map<string, string[]>();
  let error: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const long = arg === "-h" ? "--help" : arg === "-v" ? "--version" : arg;
    const match = /^--([a-z][a-z0-9-]*)(?:=([\s\S]*))?$/.exec(long);
    if (!match) {
      error ??= `Unexpected argument: ${arg}`;
      continue;
    }
    const [, name, inline] = match;
    const boolean = BOOLEAN_FLAGS.find((flag) => flag === name);
    if (boolean) {
      if (flags.has(boolean)) error ??= `Duplicate flag --${name}`;
      flags.add(boolean);
      if (inline !== undefined) error ??= `--${name} does not take a value`;
      continue;
    }
    const key = VALUE_FLAGS.find((flag) => flag === name);
    const dynamic = /^(?:var-[a-z]|(?:section|check)-[a-z0-9])[a-z0-9-]*$/.test(
      name,
    );
    if (!key && !dynamic) {
      error ??= `Unknown flag --${name}. See --help.`;
      continue;
    }
    const next = argv[i + 1];
    const value = inline ?? (next?.startsWith("-") ? undefined : next);
    if (inline === undefined && value !== undefined) i++;
    if (value === undefined || (!dynamic && !value.trim())) {
      error ??= `Missing value for --${name}`;
      continue;
    }
    if (value.includes("\0")) {
      error ??= `NUL is not allowed in --${name}`;
      continue;
    }
    if (key) {
      if (values.has(key)) error ??= `Duplicate flag --${name}`;
      values.set(key, value);
    } else {
      const flag = `--${name}`;
      const previous = fields.get(flag) ?? [];
      if (previous.length && !name.startsWith("check-"))
        error ??= `Duplicate flag ${flag}`;
      previous.push(value);
      fields.set(flag, previous);
    }
  }

  if (flags.has("interactive")) {
    if (flags.has("json"))
      error ??= "--json implies --no-interactive. Drop --interactive.";
    if (flags.has("no-interactive"))
      error ??= "Use either --interactive or --no-interactive, not both.";
    if (flags.has("describe")) error ??= "--describe does not prompt.";
  }
  if (fields.size && (flags.has("help") || flags.has("version")))
    error ??= "Use --describe to check template flags.";
  const type = values.get("type");
  if (type && !PR_TYPE_PATTERN.test(type.toLowerCase()))
    error ??= "--type must be a word like feat, fix, or hot-fix.";
  const template = values.get("template");
  if (template && !is_template_path(template))
    error ??= "--template must be a repo-relative .md or .txt path.";
  if (flags.has("draft") && flags.has("no-draft"))
    error ??= "Use either --draft or --no-draft, not both.";
  const head = values.get("head");
  if (head?.includes(":") && !/^[a-z\d][a-z\d-]*:[^:]+$/i.test(head))
    error ??= "--head must be BRANCH or OWNER:BRANCH.";
  const repo = values.get("repo");
  if (repo && !/^(?:[a-z\d.-]+(?::\d+)?\/)?[\w.-]+\/[\w.-]+$/i.test(repo))
    error ??= "--repo must be [HOST/]OWNER/REPO.";
  const title = values.get("title");
  if (title && /[\r\n]/.test(title)) error ??= "--title must be one line.";
  return { flags, values, fields, error };
}
