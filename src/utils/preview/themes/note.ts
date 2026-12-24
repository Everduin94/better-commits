import {
  S_BAR,
  S_BAR_H,
  S_CONNECT_LEFT,
  S_CORNER_BOTTOM_LEFT,
  S_CORNER_BOTTOM_RIGHT,
  S_CORNER_TOP_RIGHT,
  S_STEP_SUBMIT,
} from "@clack/prompts";
import { width, wrap } from "../layout";
import type { PreviewTheme } from "../theme";
import { colored_message } from "./default";

const TITLE = "Commit Preview";

/**
 * Clack's `note`, drawn by the theme. Interactively it joins the guide above
 * and below it exactly like Clack's (same rows, same widths, same wrapping);
 * in JSON it's a closed box.
 */
export const note_theme: PreviewTheme = {
  description: "The message in a box that joins the prompts, like Clack's note",
  frame: "self",
  render(input, colors) {
    const interactive = input.surface === "interactive";
    const message = wrap(colored_message(input, colors), input.columns - 6);
    const lines = ["", ...message.split("\n"), ""];
    const title = width(TITLE);
    const len = Math.max(...lines.map(width), title) + 2;
    const bar = colors.gray(S_BAR);
    const rows = lines.map(
      (line) => `${bar}  ${line}${" ".repeat(len - width(line))}${bar}`,
    );
    const top = `${colors.green(S_STEP_SUBMIT)}  ${colors.reset(TITLE)} ${colors.gray(
      S_BAR_H.repeat(Math.max(len - title - 1, 1)) + S_CORNER_TOP_RIGHT,
    )}`;
    const corner = interactive ? S_CONNECT_LEFT : S_CORNER_BOTTOM_LEFT;
    const bottom = colors.gray(
      corner + S_BAR_H.repeat(len + 2) + S_CORNER_BOTTOM_RIGHT,
    );
    const lead = interactive ? [bar] : [];
    return [...lead, top, ...rows, bottom].join("\n");
  },
};
