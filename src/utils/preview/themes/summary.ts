import { available, width, wrap } from "../layout";
import { preview_style } from "../style";
import type { PreviewTheme } from "../theme";
import { colored_message } from "./default";

export const summary_theme: PreviewTheme = {
  description: "A line of chips (type, scope, ticket, flags), then the message",
  frame: "guide",
  render(input, colors) {
    const { state } = input;
    const style = preview_style(colors);
    const chips = [
      state.type && style.type(state.type),
      state.scope && style.scope(state.scope),
      state.ticket && style.ticket(state.ticket),
      state.breaking_title && colors.red(colors.bold("BREAKING")),
      state.deprecates_title && colors.yellow("DEPRECATED"),
    ].filter(Boolean);
    const message = wrap(colored_message(input, colors), available(input));
    const longest = Math.max(...message.split("\n").map(width));
    const header = chips.length ? [chips.join(colors.dim(" · "))] : [];
    return [...header, colors.dim("─".repeat(longest)), message].join("\n");
  },
};
