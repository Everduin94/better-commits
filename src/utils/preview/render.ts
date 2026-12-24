import picocolors from "picocolors";
import type { PreviewInput, PreviewTheme, PreviewThemeName } from "./theme";
import { default_theme } from "./themes/default";
import { note_theme } from "./themes/note";

/**
 * Add a theme: a file in themes/, its name in PREVIEW_THEME_NAMES and an
 * entry here. The type makes the two lists agree.
 */
const PREVIEW_THEMES: Record<PreviewThemeName, PreviewTheme> = {
  default: default_theme,
  note: note_theme,
};

// The document is data: color it wherever stdout goes. The reader decides
// whether to show it; planned_message is the uncolored message.
const ANSI = picocolors.createColors(true);

export type CommitPreview = {
  theme: PreviewThemeName;
  ansi: string;
};

export function render_commit_preview(input: PreviewInput): CommitPreview {
  const theme = input.config.preview_theme;
  return { theme, ansi: PREVIEW_THEMES[theme].render(input, ANSI) };
}
