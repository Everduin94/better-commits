import stringWidth from "fast-string-width";
import { wrapAnsi } from "fast-wrap-ansi";
import type { PreviewInput } from "./theme";

/** `│  `: what Clack puts in front of every line of a flow. */
const GUIDE_WIDTH = 3;
const JSON_COLUMNS = 80;

/** Columns a "guide" theme can fill on its surface. */
export function available({ surface, columns }: PreviewInput): number {
  return Math.max(
    1,
    surface === "interactive" ? columns - GUIDE_WIDTH : columns,
  );
}

export const json_columns = JSON_COLUMNS;

/** Terminal columns of a string, ANSI-aware, wide characters included. */
export function width(text: string): number {
  return stringWidth(text);
}

/** Wraps at a column, keeping colors across the break. */
export function wrap(text: string, columns: number): string {
  return wrapAnsi(text, Math.max(1, columns), { hard: true, trim: false });
}

export function pad(line: string, columns: number): string {
  return line + " ".repeat(Math.max(0, columns - width(line)));
}
