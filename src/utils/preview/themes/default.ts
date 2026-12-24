import type { Colors } from "picocolors/types";
import { build_commit_string } from "../../build-commit-string";
import { available, wrap } from "../layout";
import { preview_style } from "../style";
import type { PreviewInput, PreviewTheme } from "../theme";

/** The planned message painted with the interactive preview's colors. */
export function colored_message(
  { state, config }: PreviewInput,
  colors: Colors,
): string {
  return build_commit_string({
    commit_state: state,
    config,
    style: preview_style(colors),
    include_trailer: true,
  });
}

export const default_theme: PreviewTheme = {
  description: "The commit message in the interactive preview's colors",
  frame: "guide",
  render: (input, colors) =>
    wrap(colored_message(input, colors), available(input)),
};
