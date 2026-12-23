import { Effect } from "effect";
import { anchor_path } from "../git";
import type { ConfigData } from "../model";
import { pr_error } from "../pull-request-error";
import { Files } from "../services/files";
import {
  select_template,
  sort_templates,
  TEMPLATE_LOCATIONS,
  TEMPLATE_STEM,
  template_entry,
  type TemplateSelection,
} from "../utils/pr/selection";
import { parse_template, type Builtins } from "../utils/pr/template";

const discover_pr_templates = Effect.fnUntraced(
  function* (root: string) {
    const files = yield* Files;
    const root_entries = yield* files.list_directory(root);
    const templates: ReturnType<typeof template_entry> = [];
    for (const [location, name] of TEMPLATE_LOCATIONS.entries()) {
      if (
        name &&
        !root_entries.some(
          (entry) => entry.kind === "directory" && entry.name === name,
        )
      )
        continue;
      const prefix = name ? `${name}/` : "";
      const entries = name
        ? yield* files.list_directory(anchor_path(root, name))
        : root_entries;
      for (const entry of entries) {
        if (entry.kind === "file")
          templates.push(...template_entry(entry.name, prefix, location, true));
        if (
          entry.kind !== "directory" ||
          entry.name.toLowerCase() !== TEMPLATE_STEM
        )
          continue;
        const folder = `${prefix}${entry.name}`;
        const children = yield* files.list_directory(anchor_path(root, folder));
        for (const child of children) {
          if (child.kind === "file")
            templates.push(
              ...template_entry(child.name, `${folder}/`, location, false),
            );
        }
      }
    }
    return sort_templates(templates);
  },
  Effect.mapError((error) =>
    pr_error(
      "TEMPLATE_INVALID",
      `Could not list ${error.path}: ${error.message}`,
    ),
  ),
);

/** The checkout's templates and the one routed for this type. */
export const match_pr_template = Effect.fnUntraced(function* (
  root: string,
  type: string | null,
  config: ConfigData,
  override: string | undefined,
) {
  const templates = yield* discover_pr_templates(root);
  const selected = select_template(
    templates,
    type,
    config.pull_request.templates,
    override,
  );
  if ("error" in selected)
    return yield* pr_error("TEMPLATE_INVALID", selected.error);
  return { paths: templates.map(({ path }) => path), selected };
});

export const read_pr_template = Effect.fnUntraced(function* (
  root: string,
  selected: TemplateSelection,
  builtins: Builtins,
) {
  const files = yield* Files;
  const template =
    selected.path === null
      ? "{{body?}}"
      : yield* files
          .read_template(root, selected.path)
          .pipe(
            Effect.mapError((error) =>
              pr_error(
                "TEMPLATE_INVALID",
                `Could not read ${error.path}: ${error.message}`,
              ),
            ),
          );
  const parsed = parse_template(template, builtins);
  if ("error" in parsed)
    return yield* pr_error(
      "TEMPLATE_INVALID",
      `${selected.path ?? "Built-in template"}: ${parsed.error}`,
    );
  return parsed;
});
