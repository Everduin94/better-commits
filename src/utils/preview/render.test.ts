import { stripVTControlCharacters } from "node:util";
import { parse, safeParse } from "valibot";
import { describe, expect, it } from "vitest";
import { CommitState, Config } from "../../valibot-state";
import { build_commit_string } from "../build-commit-string";
import { render_commit_preview } from "./render";

const state = parse(CommitState, {
  type: "feat",
  scope: "app",
  title: "add filters 🎉 日本語",
  ticket: "TAC-1",
  body: "one.\\ntwo.",
  breaking_title: "gone",
  trailer: "ai-generated: yes",
});

function preview(preview_theme: string) {
  const config = parse(Config, { preview_theme });
  return {
    config,
    ...render_commit_preview({ state, config }),
  };
}

describe("render_commit_preview", () => {
  it("colors the default theme and keeps the plain message under the colors", () => {
    const { ansi, theme, config } = preview("default");
    expect(theme).toBe("default");
    expect(ansi).toContain("\u001b[34mfeat\u001b[39m");
    expect(stripVTControlCharacters(ansi)).toBe(
      build_commit_string({
        commit_state: state,
        config,
        include_trailer: true,
      }),
    );
  });

  it("colors even when stdout isn't a TTY: the document is data", () => {
    expect(preview("default").ansi).toContain("\u001b[");
  });

  it("frames the note theme with rows as wide as its rule, wide characters included", () => {
    const { ansi, theme } = preview("note");
    expect(theme).toBe("note");
    const rows = stripVTControlCharacters(ansi).split("\n");
    expect(rows[0]).toMatch(/^◇ {2}Commit Preview ─+╮$/);
    expect(rows.at(-1)).toMatch(/^╰─+╯$/);
    const [first, ...rest] = rows;
    const middle = rest.slice(0, -1);
    expect(
      middle.every((row) => row.startsWith("│") && row.endsWith("│")),
    ).toBe(true);
    // The emoji and CJK title is two columns per character: the title row has
    // fewer characters than the rule but the same number of columns.
    const columns = (text: string) =>
      [...text].reduce(
        (sum, char) =>
          sum +
          (/\p{Extended_Pictographic}|[\u3040-\u9fff]/u.test(char) ? 2 : 1),
        0,
      );
    expect(new Set([first, ...middle, rest.at(-1)!].map(columns)).size).toBe(1);
  });

  it("rejects an unknown theme in the config", () => {
    const result = safeParse(Config, { preview_theme: "nope" });
    expect(result.success).toBe(false);
  });

  it("defaults to the note theme, the look the preview always had", () => {
    expect(parse(Config, {}).preview_theme).toBe("note");
  });
});
