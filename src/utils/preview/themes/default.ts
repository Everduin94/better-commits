import { build_commit_string } from "../../build-commit-string";
import { preview_style } from "../style";
import type { PreviewTheme } from "../theme";

export const default_theme: PreviewTheme = {
  description: "The commit message in the interactive preview's colors",
  render: ({ state, config }, colors) =>
    build_commit_string({
      commit_state: state,
      config,
      style: preview_style(colors),
      include_trailer: true,
    }),
};
