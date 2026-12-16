import { Effect } from "effect";
import type { CommitData, ConfigData, RepoContext } from "../model";
import { Terminal } from "../services/terminal";
import { clean_commit_title } from "../utils/clean-commit-title";
import { get_commit_title_size } from "../utils/commit-title-size";
import {
  infer_ticket_from_branch,
  infer_type_from_branch,
} from "../utils/infer";
import {
  cache_message,
  inferred_message,
  optional_message,
} from "../utils/messages";
import { get_cached, set_cached } from "./cache";
import { prompt_commit_footer } from "./commit-footer.prompt";
import { prompt_commit_scope } from "./commit-scope.prompt";
import { prompt_commit_status } from "./commit-status.prompt";
import { optional_current_branch } from "../git";

export const prompt_commit_fields = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
  repo: RepoContext,
) {
  yield* prompt_commit_status(config, repo);
  const branch = yield* Effect.cached(optional_current_branch(repo));
  yield* prompt_type(config, state, branch);
  yield* prompt_commit_scope(config, state, branch);
  yield* prompt_ticket(config, state, branch);
  yield* prompt_title(config, state);
  yield* prompt_body(config, state);
  yield* prompt_commit_footer(config, state);
});

const prompt_type = Effect.fnUntraced(function* <R>(
  config: ConfigData,
  state: CommitData,
  branch: Effect.Effect<string, never, R>,
) {
  const type = config.commit_type;
  if (!type.enable) return;
  const terminal = yield* Terminal;
  const cached = yield* get_cached(config.cache_last_value, "commit_type");
  let initial = type.initial_value;
  let message = "Select a commit type";
  if (cached) {
    initial = cached;
    message = cache_message("Commit type");
  } else if (type.infer_type_from_branch) {
    const inferred = infer_type_from_branch(yield* branch, type.options);
    if (inferred) {
      initial = inferred;
      message = inferred_message("Commit type");
    }
  }

  const selected = yield* terminal.select(
    {
      message,
      initialValue: initial,
      maxItems: type.max_items,
      options: type.options,
    },
    type.autocomplete,
  );
  yield* set_cached(config.cache_last_value, "commit_type", selected);
  const data = type.options.findLast(({ value }) => value === selected);
  state.trailer = data?.trailer ?? "";
  state.type =
    type.append_emoji_to_commit && type.emoji_commit_position === "Start"
      ? `${data?.emoji ?? ""} ${selected}`.trim()
      : selected;
});

const prompt_ticket = Effect.fnUntraced(function* <R>(
  config: ConfigData,
  state: CommitData,
  branch: Effect.Effect<string, never, R>,
) {
  const ticket = config.check_ticket;
  const terminal = yield* Terminal;
  const cached = yield* get_cached(config.cache_last_value, "commit_ticket");
  let initial = state.ticket;
  let message = optional_message("Add ticket / issue");
  if (cached) {
    initial = cached;
    message = cache_message("Ticket / issue");
  } else if (ticket.infer_ticket) {
    const inferred = infer_ticket_from_branch(yield* branch, ticket);
    if (inferred) {
      initial = inferred;
      message = inferred_message("Ticket / issue");
    }
  }
  state.ticket = initial;
  if (ticket.confirm_ticket) {
    state.ticket = yield* terminal.text({
      message,
      placeholder: "",
      initialValue: initial,
    });
    yield* set_cached(config.cache_last_value, "commit_ticket", state.ticket);
  }
  if (
    ticket.prepend_hashtag === "Always" &&
    state.ticket &&
    !state.ticket.startsWith("#")
  ) {
    state.ticket = "#" + state.ticket;
  }
});

const prompt_title = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
) {
  const terminal = yield* Terminal;
  const cached = yield* get_cached(config.cache_last_value, "commit_title");
  const title = yield* terminal.text({
    message: cached
      ? cache_message("Commit title")
      : "Write a brief title describing the commit",
    initialValue: cached || state.title,
    placeholder: "",
    validate: (value) => {
      if (!value) return "Please enter a title";
      const size = get_commit_title_size(
        { ...state, title: value },
        { include_ticket: config.check_ticket.add_to_title },
      );
      if (size > config.commit_title.max_size)
        return `Exceeded max length. Title max [${config.commit_title.max_size}]`;
    },
  });
  yield* set_cached(config.cache_last_value, "commit_title", title);
  const type = config.commit_type;
  const data = type.options.findLast(({ value }) => value === state.type);
  state.title = clean_commit_title(
    type.append_emoji_to_commit && type.emoji_commit_position === "After-Colon"
      ? `${data?.emoji ?? ""} ${title}`.trim()
      : title,
  );
});

const prompt_body = Effect.fnUntraced(function* (
  config: ConfigData,
  state: CommitData,
) {
  if (!config.commit_body.enable) return;
  const terminal = yield* Terminal;
  const cached = yield* get_cached(config.cache_last_value, "commit_body");
  state.body = yield* terminal.text({
    message: cached
      ? cache_message("Commit body")
      : optional_message("Write a detailed description of the changes"),
    initialValue: cached,
    placeholder: "",
    validate: (value) =>
      config.commit_body.required && !value
        ? "Please enter a description"
        : undefined,
  });
  yield* set_cached(config.cache_last_value, "commit_body", state.body);
});
