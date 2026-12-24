import picocolors from "picocolors";
import type { Colors } from "picocolors/types";
import { json_columns } from "./layout";
import type { PreviewInput, PreviewTheme, PreviewThemeName } from "./theme";
import { card_theme } from "./themes/card";
import { compact_theme } from "./themes/compact";
import { default_theme } from "./themes/default";
import { note_theme } from "./themes/note";
import { summary_theme } from "./themes/summary";

/**
 * Add a theme: a file in themes/, its name in PREVIEW_THEME_NAMES and an
 * entry here. The type makes the two lists agree.
 */
const PREVIEW_THEMES: Record<PreviewThemeName, PreviewTheme> = {
  default: default_theme,
  note: note_theme,
  compact: compact_theme,
  summary: summary_theme,
  card: card_theme,
};

// The document is data: color it wherever stdout goes. The reader decides
// whether to show it; planned_message is the uncolored message.
const ANSI = picocolors.createColors(true);

export type CommitPreview = {
  theme: PreviewThemeName;
  ansi: string;
};

type JsonPreviewInput = Pick<PreviewInput, "state" | "config">;
type InteractivePreviewInput = JsonPreviewInput & Pick<PreviewInput, "columns">;

export function render_commit_preview(input: JsonPreviewInput): CommitPreview {
  const theme = input.config.preview_theme;
  return {
    theme,
    ansi: PREVIEW_THEMES[theme].render(
      { ...input, surface: "json", columns: json_columns },
      ANSI,
    ),
  };
}

/** What the prompt flow prints before "Confirm Commit?". */
export function render_interactive_preview(
  input: InteractivePreviewInput,
  colors: Colors,
): { frame: PreviewTheme["frame"]; text: string } {
  const theme = PREVIEW_THEMES[input.config.preview_theme];
  return {
    frame: theme.frame,
    text: theme.render({ ...input, surface: "interactive" }, colors),
  };
}
