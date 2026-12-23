import { Effect } from "effect";
import { Terminal } from "../services/terminal";
import { optional_message, space_to_select_message } from "../utils/messages";
import { display_text } from "../utils/pr/help";
import type { TemplateSelection } from "../utils/pr/selection";
import { is_builtin, type PrField } from "../utils/pr/template";

export const select_pr_template = Effect.fnUntraced(function* (
  paths: string[],
  selected: TemplateSelection,
) {
  const terminal = yield* Terminal;
  const options = paths.map((path) => ({
    value: path,
    label: display_text(path),
  }));
  if (!selected.path) options.unshift({ value: "", label: "(no template)" });
  const path = yield* terminal.select({
    message: "No matching template. Use a different one?",
    options,
    initialValue: selected.path ?? "",
  });
  if (path === (selected.path ?? "")) return selected;
  return { path, source: "prompt" } satisfies TemplateSelection;
});

export const prompt_pr_title = Effect.fnUntraced(function* (title: string) {
  const terminal = yield* Terminal;
  const initial = display_text(title);
  const answer = yield* terminal.text({
    message: "PR title",
    initialValue: initial,
    defaultValue: initial,
    validate: (value) =>
      !value?.trim() || /[\r\n\0]/.test(value)
        ? "Enter a single-line title"
        : undefined,
  });
  return answer === initial ? title : answer;
});

export const prompt_pr_fields = Effect.fnUntraced(function* (
  fields: PrField[],
) {
  const terminal = yield* Terminal;
  for (const field of fields) {
    if (field.source === "flag" || is_builtin(field.name)) continue;
    const name = field.name.replaceAll("_", " ");
    const label = display_text(
      field.label ?? name.charAt(0).toUpperCase() + name.slice(1),
    );
    // An ambiguous flag can't be used to recover this answer if gh fails.
    if (fields.filter((other) => other.flag === field.flag).length > 1) {
      yield* terminal.log(
        "warn",
        `${label}: duplicate field flags; keeping the template's value.`,
      );
      continue;
    }
    if (field.kind === "multiselect") {
      if (
        new Set(field.choices.map((choice) => choice.toLowerCase())).size !==
        field.choices.length
      ) {
        yield* terminal.log(
          "warn",
          `${label}: duplicate checklist labels; keeping the template's checks.`,
        );
        continue;
      }
      field.value = yield* terminal.multiselect({
        message: space_to_select_message(optional_message(label)),
        required: false,
        initialValues: field.value,
        options: field.choices.map((choice) => ({
          value: choice,
          label: display_text(choice),
        })),
      });
    } else {
      const initialValue =
        field.value === null ? undefined : display_text(field.value);
      const answer = yield* terminal.text({
        message: field.required ? label : optional_message(label),
        hint: field.description,
        initialValue,
        validate: (value) =>
          field.required && !value?.trim() ? "A value is required" : undefined,
      });
      if (answer === initialValue) continue;
      field.value = answer;
    }
    field.source = "prompt";
  }
});
