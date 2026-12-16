import { Effect } from "effect";
import type { CommitData, ConfigData } from "../model";
import { Terminal } from "../services/terminal";
import {
  cache_message,
  optional_message,
  space_to_select_message,
} from "../utils/messages";
import { get_cached, set_cached } from "./cache";

const OPTIONS = [
  {
    value: "closes",
    label: "closes <issue/ticket>",
    hint: "Attempts to infer ticket from branch",
  },
  {
    value: "trailer",
    label: "trailer",
    hint: "Appends trailer based on commit type",
  },
  {
    value: "breaking-change",
    label: "breaking change",
    hint: "Add breaking change",
  },
  { value: "deprecated", label: "deprecated", hint: "Add deprecated change" },
  { value: "custom", label: "custom", hint: "Add a custom footer" },
] as const;

export const prompt_commit_footer = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
) {
  if (!config.commit_footer.enable) return;
  const terminal = yield* Terminal;
  const allowed = config.commit_footer.options;
  const options = OPTIONS.filter(({ value }) => allowed.includes(value));
  const cache = yield* get_cached(config.cache_last_value, "commit_footer");
  const initial = cache
    ? cache.split(",").flatMap((value) => {
        const option = options.find(
          (candidate) => candidate.value === value.trim(),
        );
        return option ? [option.value] : [];
      })
    : config.commit_footer.initial_value.filter((value) =>
        allowed.includes(value),
      );
  const selection = yield* terminal.multiselect({
    message: space_to_select_message(
      cache
        ? cache_message("Commit footers")
        : optional_message("Select optional footers"),
    ),
    initialValues: initial,
    options,
    required: false,
  });

  let breaking_title = "";
  let breaking_body = "";
  let deprecates_title = "";
  let deprecates_body = "";
  let custom_footer = "";
  if (selection.includes("breaking-change")) {
    breaking_title = yield* footer_text(
      "Breaking changes: Write a short title / summary",
      true,
    );
    breaking_body = yield* footer_text(
      optional_message(
        "Breaking Changes: Write a description & migration instructions",
      ),
    );
  }
  if (selection.includes("deprecated")) {
    deprecates_title = yield* footer_text(
      "Deprecated: Write a short title / summary",
      true,
    );
    deprecates_body = yield* footer_text(
      optional_message("Deprecated: Write a description"),
    );
  }
  if (selection.includes("custom")) {
    custom_footer = yield* footer_text("Write a custom footer");
  }

  yield* set_cached(
    config.cache_last_value,
    "commit_footer",
    selection.join(","),
  );
  state.breaking_title = breaking_title;
  state.breaking_body = breaking_body;
  state.deprecates_title = deprecates_title;
  state.deprecates_body = deprecates_body;
  state.custom_footer = custom_footer;
  state.closes = selection.includes("closes") ? "Closes:" : "";
  if (!selection.includes("trailer")) state.trailer = "";
});

const footer_text = Effect.fnUntraced(function* (
  message: string,
  required = false,
) {
  const terminal = yield* Terminal;
  return yield* terminal.text({
    message,
    placeholder: "",
    validate: (value) =>
      required && !value ? "Please enter a title / summary" : undefined,
  });
});
