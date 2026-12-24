import type { Colors } from "picocolors/types";
import type { CommitData, ConfigData } from "../../model";

/** The names `preview_theme` accepts. */
export const PREVIEW_THEME_NAMES = [
  "default",
  "note",
  "compact",
  "summary",
  "card",
] as const;
export type PreviewThemeName = (typeof PREVIEW_THEME_NAMES)[number];

/** Where a preview is shown: a prompt flow's terminal, or a JSON consumer. */
type PreviewSurface = "interactive" | "json";

export type PreviewInput = {
  readonly state: CommitData;
  readonly config: ConfigData;
  readonly surface: PreviewSurface;
  /** Terminal columns the whole preview may fill, guide included. */
  readonly columns: number;
};

/**
 * Renders the preview of a planned commit: its style (colors) and its
 * structure (what's shown and how it's laid out). Pure. Paint with `colors`,
 * not an imported picocolors, so the caller decides whether there's color.
 */
export type PreviewTheme = {
  readonly description: string;
  /**
   * "guide": render() returns the content only. Interactively it's printed
   * inside Clack's guide (`│  `) like a log step, so the theme never draws the
   * guide and `available(input)` columns are its to fill.
   * "self": render() returns everything, the guide included: the theme joins
   * the prompts above and below it (what Clack's `note` does).
   */
  readonly frame: "guide" | "self";
  render(input: PreviewInput, colors: Colors): string;
};
