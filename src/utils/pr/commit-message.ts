import type { ConfigData } from "../../model";

const EMOJI_PREFIX = /^(?:\p{Extended_Pictographic}\S*\s+)+/u;
const HEADER = String.raw`(?<type>[a-z][a-z\d-]*)(?:\((?<scope>[^()]+)\))?`;
const DESCRIPTION = String.raw`!?:[ \t]+(?<description>.+)$`;
const CONVENTIONAL = new RegExp(`^${HEADER}${DESCRIPTION}`, "i");
const PROJECT_TICKET = String.raw`#?[a-z][a-z0-9]*-\d+`;
const TICKET = String.raw`(?<ticket>${PROJECT_TICKET}|#?\d+)`;
const MARKED_TICKET = String.raw`(?<ticket>${PROJECT_TICKET}|#\d+)`;

export function parse_subject(
  subject: string,
  config: ConfigData["check_ticket"],
) {
  let header = subject.replace(EMOJI_PREFIX, "");
  let ticket = "";
  const { add_to_title, surround, title_position } = config;
  const pattern = surround
    ? `\\${surround[0]}${TICKET}\\${surround[1]}`
    : TICKET;
  if (add_to_title && title_position === "beginning") {
    const prefix = new RegExp(`^${pattern}[ \\t]+`, "i").exec(subject);
    if (prefix) {
      const rest = subject.slice(prefix[0].length).replace(EMOJI_PREFIX, "");
      if (CONVENTIONAL.test(rest)) {
        header = rest;
        ticket = prefix.groups?.ticket ?? "";
      }
    }
  }

  let parsed = CONVENTIONAL.exec(header)?.groups;
  if (add_to_title && title_position === "before-colon") {
    const spacing = surround ? "*" : "+";
    parsed =
      new RegExp(
        `^${HEADER}[ \\t]${spacing}${pattern}${DESCRIPTION}`,
        "i",
      ).exec(header)?.groups ?? parsed;
    ticket = parsed?.ticket ?? "";
  }

  let description = (parsed?.description ?? header).replace(EMOJI_PREFIX, "");
  if (
    add_to_title &&
    (title_position === "start" || title_position === "end")
  ) {
    // Bare numbers at either edge can be part of the description.
    const edge_ticket = surround ? pattern : MARKED_TICKET;
    const edge =
      title_position === "start"
        ? `^${edge_ticket}(?:[ \\t]+|$)`
        : `(?:^|[ \\t]+)${edge_ticket}$`;
    const match = new RegExp(edge, "i").exec(description);
    if (match) {
      ticket = match.groups?.ticket ?? "";
      description =
        description.slice(0, match.index) +
        description.slice(match.index + match[0].length);
    }
  }
  return {
    type: parsed?.type.toLowerCase() ?? "",
    scope: parsed?.scope ?? "",
    ticket,
    description,
  };
}

export function split_commit_message(message: string) {
  const newline = message.indexOf("\n");
  if (newline < 0) return { subject: message, body: "" };
  return {
    subject: message.slice(0, newline).replace(/\r$/, ""),
    body: message.slice(newline + 1).replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, ""),
  };
}
