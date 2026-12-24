import type { Colors } from "picocolors/types";
import type { CommitData, ConfigData } from "../../model";

/** The names `preview_theme` accepts. */
export const PREVIEW_THEME_NAMES = ["default", "note"] as const;
export type PreviewThemeName = (typeof PREVIEW_THEME_NAMES)[number];

export type PreviewInput = {
  readonly state: CommitData;
  readonly config: ConfigData;
};

/**
 * Renders the preview of a planned commit: its style (colors) and its
 * structure (what's shown and how it's laid out). Pure. Paint with `colors`,
 * not an imported picocolors, so the caller decides whether there's color.
 */
export type PreviewTheme = {
  readonly description: string;
  render(input: PreviewInput, colors: Colors): string;
};
