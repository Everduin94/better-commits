import {
  S_BAR,
  S_BAR_H,
  S_CORNER_BOTTOM_LEFT,
  S_CORNER_BOTTOM_RIGHT,
  S_CORNER_TOP_LEFT,
  S_CORNER_TOP_RIGHT,
} from "@clack/prompts";
import { available, pad, width, wrap } from "../layout";
import { preview_style } from "../style";
import type { PreviewTheme } from "../theme";
import { colored_message } from "./default";

const LABEL = "Commit Preview";

/** A closed rounded box: label on the left of the top edge, ticket on the right. */
export const card_theme: PreviewTheme = {
  description: "A rounded box with the ticket on the right of its top edge",
  frame: "guide",
  render(input, colors) {
    const style = preview_style(colors);
    const ticket = input.state.ticket ? style.ticket(input.state.ticket) : "";
    // Top edge: `╭─ label ───── ticket ─╮`, at least one dash between.
    const edge_min = width(LABEL) + (ticket ? width(ticket) + 5 : 3);
    const message = wrap(colored_message(input, colors), available(input) - 4);
    const lines = message.split("\n");
    const inner = Math.max(edge_min, ...lines.map(width));
    const fill = inner - width(LABEL) - (ticket ? width(ticket) + 4 : 2);
    const line = (text: string) => colors.gray(text);
    const top =
      line(`${S_CORNER_TOP_LEFT}${S_BAR_H} `) +
      colors.reset(LABEL) +
      line(` ${S_BAR_H.repeat(fill)}${ticket ? " " : ""}`) +
      ticket +
      line(`${ticket ? " " : ""}${S_BAR_H}${S_CORNER_TOP_RIGHT}`);
    return [
      top,
      ...lines.map(
        (text) => `${line(S_BAR)} ${pad(text, inner)} ${line(S_BAR)}`,
      ),
      line(
        S_CORNER_BOTTOM_LEFT +
          S_BAR_H.repeat(inner + 2) +
          S_CORNER_BOTTOM_RIGHT,
      ),
    ].join("\n");
  },
};
