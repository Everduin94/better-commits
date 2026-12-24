import { available, wrap } from "../layout";
import type { PreviewTheme } from "../theme";
import { colored_message } from "./default";

export const compact_theme: PreviewTheme = {
  description: "The title line, and what else the commit carries",
  frame: "guide",
  render(input, colors) {
    const { state } = input;
    const [title] = colored_message(input, colors).split("\n");
    const extras = [
      state.body && "body",
      state.breaking_title && "breaking",
      state.deprecates_title && "deprecated",
      state.custom_footer && "footer",
      state.closes && state.ticket && "closes",
      state.trailer && "trailer",
    ].filter(Boolean);
    const tail = extras.length ? ` ${colors.dim(`+${extras.join(" +")}`)}` : "";
    return wrap(title + tail, available(input));
  },
};
