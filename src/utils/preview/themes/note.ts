import { stripVTControlCharacters } from "node:util";
import {
  S_BAR,
  S_BAR_H,
  S_CORNER_BOTTOM_LEFT,
  S_CORNER_BOTTOM_RIGHT,
  S_CORNER_TOP_RIGHT,
  S_STEP_SUBMIT,
} from "@clack/prompts";
import type { PreviewTheme } from "../theme";
import { default_theme } from "./default";

const TITLE = "Commit Preview";
const graphemes = new Intl.Segmenter();
// Emoji and East Asian wide characters take two terminal columns.
const WIDE =
  /\p{Extended_Pictographic}|[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;

function width(text: string): number {
  let columns = 0;
  for (const { segment } of graphemes.segment(stripVTControlCharacters(text)))
    columns += WIDE.test(segment) ? 2 : 1;
  return columns;
}

/**
 * The default message in the frame of the interactive Commit Preview (Clack's
 * note), closed at the bottom since there's no prompt below it.
 */
export const note_theme: PreviewTheme = {
  description: "The default message in a box like the interactive preview",
  render(input, colors) {
    const lines = ["", ...default_theme.render(input, colors).split("\n"), ""];
    // Two spaces of padding on each side of the widest line.
    const inner = Math.max(width(TITLE), ...lines.map(width)) + 4;
    const bar = colors.gray(S_BAR);
    const rule = (length: number) => S_BAR_H.repeat(length);
    return [
      `${colors.green(S_STEP_SUBMIT)}  ${colors.reset(TITLE)} ${colors.gray(rule(inner - width(TITLE) - 3) + S_CORNER_TOP_RIGHT)}`,
      ...lines.map(
        (line) => `${bar}  ${line}${" ".repeat(inner - 2 - width(line))}${bar}`,
      ),
      colors.gray(S_CORNER_BOTTOM_LEFT + rule(inner) + S_CORNER_BOTTOM_RIGHT),
    ].join("\n");
  },
};
