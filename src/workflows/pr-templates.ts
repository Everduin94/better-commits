import { Effect } from "effect";
import { anchor_path } from "../git";
import { pr_error } from "../pull-request-error";
import { Files } from "../services/files";
import {
  sort_templates,
  TEMPLATE_LOCATIONS,
  TEMPLATE_STEM,
  template_entry,
} from "../utils/pr/selection";

export const discover_pr_templates = Effect.fnUntraced(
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
