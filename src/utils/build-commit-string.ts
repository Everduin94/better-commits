import { InferOutput } from "valibot";
import { CommitState, Config } from "../valibot-state";
import { PLAIN_STYLE, type CommitStyle } from "./preview/style";

type BuildCommitStringInput = {
  commit_state: InferOutput<typeof CommitState>;
  config: InferOutput<typeof Config>;
  /** Paints each part. The default, plain, is the message Git gets. */
  style?: CommitStyle;
  escape_quotes?: boolean;
  include_trailer?: boolean;
};

export function build_commit_string({
  commit_state,
  config,
  style = PLAIN_STYLE,
  escape_quotes = false,
  include_trailer = false,
}: BuildCommitStringInput): string {
  let commit_string = "";
  if (commit_state.type) {
    commit_string += style.type(commit_state.type);
  }

  if (commit_state.scope) {
    commit_string += `(${style.scope(commit_state.scope)})`;
  }

  let title_ticket = commit_state.ticket;
  const surround = config.check_ticket.surround;
  if (commit_state.ticket && surround) {
    const open_token = surround.charAt(0);
    const close_token = surround.charAt(1);
    title_ticket = `${open_token}${commit_state.ticket}${close_token}`;
  }

  const position_beginning = config.check_ticket.title_position === "beginning";
  if (title_ticket && config.check_ticket.add_to_title && position_beginning) {
    commit_string = `${style.ticket(title_ticket)} ${commit_string}`;
  }

  const position_before_colon =
    config.check_ticket.title_position === "before-colon";
  if (
    title_ticket &&
    config.check_ticket.add_to_title &&
    position_before_colon
  ) {
    const spacing =
      commit_state.scope || (commit_state.type && !config.check_ticket.surround)
        ? " "
        : "";
    commit_string += style.ticket(spacing + title_ticket);
  }

  if (
    commit_state.breaking_title &&
    config.breaking_change.add_exclamation_to_title
  ) {
    commit_string += style.bang("!");
  }

  if (
    commit_state.scope ||
    commit_state.type ||
    (title_ticket && position_before_colon)
  ) {
    commit_string += ": ";
  }

  const position_start = config.check_ticket.title_position === "start";
  const position_end = config.check_ticket.title_position === "end";
  if (title_ticket && config.check_ticket.add_to_title && position_start) {
    commit_string += style.ticket(title_ticket) + " ";
  }

  if (commit_state.title) {
    commit_string += style.title(commit_state.title);
  }

  if (title_ticket && config.check_ticket.add_to_title && position_end) {
    commit_string += " " + style.ticket(title_ticket);
  }

  if (commit_state.body) {
    let body = commit_state.body;
    if (config.commit_body.split_by_period) {
      body = body.replace(/\.\s+/g, ".\n");
    }
    const res = body
      .split("\\n")
      .map((value) => style.body(value.trim()))
      .join("\n");

    commit_string += `\n\n${res}`;
  }

  if (commit_state.breaking_title) {
    commit_string += `\n\n${style.breaking_title(`BREAKING CHANGE: ${commit_state.breaking_title}`)}`;
  }

  if (commit_state.breaking_body) {
    commit_string += `\n\n${style.breaking_body(commit_state.breaking_body)}`;
  }

  if (commit_state.deprecates_title) {
    commit_string += `\n\n${style.deprecated_title(`DEPRECATED: ${commit_state.deprecates_title}`)}`;
  }

  if (commit_state.deprecates_body) {
    commit_string += `\n\n${style.deprecated_body(commit_state.deprecates_body)}`;
  }

  if (commit_state.custom_footer) {
    const res = commit_state.custom_footer
      .split("\\n")
      .map((value) => style.footer(value.trim()))
      .join("\n");
    commit_string += `\n\n${res}`;
  }

  if (commit_state.closes && commit_state.ticket) {
    commit_string += `\n\n${style.closes(commit_state.closes)} ${style.ticket(commit_state.ticket)}`;
  }

  if (include_trailer && commit_state.trailer) {
    commit_string += `\n\n${style.trailer(commit_state.trailer)}`;
  }

  if (escape_quotes) {
    commit_string = commit_string.replaceAll('"', '\\"').replaceAll("`", "\\`");
  }

  return commit_string;
}
