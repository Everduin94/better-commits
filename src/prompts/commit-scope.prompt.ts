import { Effect } from "effect";
import type { CommitData, ConfigData } from "../model";
import { Terminal } from "../services/terminal";
import { infer_scope_from_branch } from "../utils/infer";
import { cache_message, inferred_message } from "../utils/messages";
import { CUSTOM_SCOPE_KEY } from "../valibot-consts";
import { get_cached, set_cached } from "./cache";

export const prompt_commit_scope = Effect.fnUntraced(function* <R>(
  config: ConfigData,
  state: CommitData,
  current_branch: Effect.Effect<string, never, R>,
) {
  const scope = config.commit_scope;
  if (!scope.enable) return;
  const terminal = yield* Terminal;
  const cached = yield* get_cached(config.cache_last_value, "commit_scope");
  let initial = scope.initial_value;
  let message = "Select a commit scope";
  if (cached) {
    initial = cached;
    message = cache_message("Commit scope");
  } else if (scope.infer_scope_from_branch) {
    const inferred = infer_scope_from_branch(
      yield* current_branch,
      scope.options,
    );
    if (inferred) {
      initial = inferred;
      message = inferred_message("Commit scope");
    }
  }

  const selected = yield* terminal.select(
    {
      message,
      initialValue: initial,
      maxItems: scope.max_items,
      options: scope.options,
    },
    scope.autocomplete,
  );
  yield* set_cached(config.cache_last_value, "commit_scope", selected);
  if (selected === CUSTOM_SCOPE_KEY && scope.custom_scope) {
    state.scope = yield* terminal.text({
      message: "Write a custom scope",
      placeholder: "",
    });
  } else {
    state.scope = selected;
  }
});
