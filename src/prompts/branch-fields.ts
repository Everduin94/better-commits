import { Effect } from "effect";
import type { BranchData, ConfigData } from "../model";
import { Terminal } from "../services/terminal";
import { optional_message } from "../utils/messages";
import { branch_component_error } from "../utils/validate-branch-name";
import { CUSTOM_SCOPE_KEY } from "../valibot-consts";
import { get_cached, set_cached } from "./cache";

const BRANCH_ACTION_OPTIONS = [
  { value: "branch", label: "Branch" },
  { value: "worktree", label: "Worktree" },
] satisfies { value: BranchData["checkout"]; label: string }[];

export const prompt_branch_fields = Effect.fnUntraced(function* (
  config: ConfigData,
  state: BranchData,
) {
  const terminal = yield* Terminal;
  if (config.worktrees.enable) {
    state.checkout = yield* terminal.select<BranchData["checkout"]>({
      message: "Checkout a branch or create a worktree?",
      initialValue: state.checkout || config.branch_action_default,
      options: BRANCH_ACTION_OPTIONS,
    });
  }

  if (config.branch_user.enable) {
    const required = config.branch_user.required;
    const initial =
      state.user || (yield* get_cached(config.cache_last_value, "username"));
    const user = yield* terminal.text({
      message: required
        ? "Type your git username"
        : optional_message("Type your git username"),
      placeholder: "",
      initialValue: initial,
      validate: (value) => {
        if (required && !value) return "Please enter a username";
        return branch_component_error(value && slug(value));
      },
    });
    state.user = slug(user);
    yield* set_cached(config.cache_last_value, "username", state.user);
  }

  if (config.branch_type.enable) {
    state.type = yield* terminal.select(
      {
        message: "Select a branch type",
        initialValue: state.type || config.commit_type.initial_value,
        options: config.commit_type.options,
      },
      config.branch_type.autocomplete,
    );
  }

  if (config.branch_ticket.enable) {
    state.ticket = yield* branch_text(
      "Type ticket / issue number",
      "Please enter a ticket / issue",
      config.branch_ticket.required,
      state.ticket,
    );
  }

  if (config.branch_scope.enable) {
    const scope = yield* terminal.select(
      {
        message: "Select a branch scope",
        initialValue: state.scope || config.commit_scope.initial_value,
        options: config.commit_scope.options,
      },
      config.branch_scope.autocomplete,
    );
    state.scope =
      scope === CUSTOM_SCOPE_KEY && config.commit_scope.custom_scope
        ? yield* terminal.text({
            message: "Write a custom scope",
            placeholder: "",
            validate: branch_component_error,
          })
        : scope;
  }

  if (config.branch_version.enable) {
    state.version = yield* branch_text(
      "Type version number",
      "Please enter a version",
      config.branch_version.required,
      state.version,
    );
  }

  state.description = slug(
    yield* terminal.text({
      message: "Type a short description",
      initialValue: state.description,
      placeholder: "",
      validate: (value) => {
        if (!value) return "Please enter a description";
        if (value.length > config.branch_description.max_length) {
          return `Exceeded max length. Description max [${config.branch_description.max_length}]`;
        }
        return branch_component_error(slug(value));
      },
    }),
  );
});

const branch_text = Effect.fnUntraced(function* (
  message: string,
  missing: string,
  required: boolean,
  initial: string,
) {
  const terminal = yield* Terminal;
  return yield* terminal.text({
    message: required ? message : optional_message(message),
    initialValue: initial,
    placeholder: "",
    validate: (value) =>
      required && !value ? missing : branch_component_error(value),
  });
});

function slug(value: string): string {
  return value.replace(/\s+/g, "-").toLowerCase();
}
