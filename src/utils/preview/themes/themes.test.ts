import { stripVTControlCharacters } from "node:util";
import picocolors from "picocolors";
import { parse } from "valibot";
import { describe, expect, it } from "vitest";
import { CommitState, Config } from "../../../valibot-state";
import { available, width } from "../layout";
import { render_commit_preview, render_interactive_preview } from "../render";
import { PREVIEW_THEME_NAMES } from "../theme";

const colors = picocolors.createColors(true);
const states = {
  full: {
    type: "feat",
    scope: "app",
    title: "add filters and keep their state in the URL",
    ticket: "TAC-123",
    body: "Filters persist in the URL.\\nClearing resets paging.",
    breaking_title: "removes the legacy filter param",
    trailer: "ai-generated: yes",
  },
  title_only: { title: "only a title" },
  wide_chars: {
    type: "fix",
    title: "日本語のタイトル 🎉 with emoji",
    body: "本文 本文 本文 本文 本文 本文 本文 本文 本文 本文 本文 本文",
  },
  long_word: {
    type: "fix",
    title: "x".repeat(120),
    body: "https://example.com/" + "y".repeat(100),
  },
};

function lines(ansi: string) {
  return stripVTControlCharacters(ansi).split("\n");
}

describe.each(PREVIEW_THEME_NAMES)("%s theme", (name) => {
  const config = parse(Config, { preview_theme: name });
  describe.each(Object.entries(states))("%s", (_label, input) => {
    const state = parse(CommitState, input);

    it.each([40, 48, 80, 120])(
      "never draws past %i columns, guide included",
      (columns) => {
        const { text, frame } = render_interactive_preview(
          { state, config, columns },
          colors,
        );
        // A "guide" line gets `│  ` in front; a "self" line is as written.
        const guide = frame === "guide" ? 3 : 0;
        for (const line of lines(text))
          expect(width(line) + guide).toBeLessThanOrEqual(columns);
      },
    );

    it("keeps JSON previews within their columns", () => {
      const { ansi } = render_commit_preview({ state, config });
      for (const line of lines(ansi))
        expect(width(line)).toBeLessThanOrEqual(80);
    });
  });
});

describe.each(["note", "card"] as const)("%s box", (name) => {
  it.each([40, 48, 80])("has rows of equal width at %i columns", (columns) => {
    const config = parse(Config, { preview_theme: name });
    const state = parse(CommitState, states.full);
    const { text } = render_interactive_preview(
      { state, config, columns },
      colors,
    );
    const widths = new Set(
      lines(text)
        .filter((line) => line !== "│")
        .map(width),
    );
    expect(widths.size).toBe(1);
  });
});

it("gives a guide theme the columns left after the guide", () => {
  const config = parse(Config, {});
  const state = parse(CommitState, states.full);
  expect(
    available({ state, config, surface: "interactive", columns: 48 }),
  ).toBe(45);
  expect(available({ state, config, surface: "json", columns: 80 })).toBe(80);
});
