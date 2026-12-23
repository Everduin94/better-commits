import { PassThrough } from "node:stream";
import { stripVTControlCharacters } from "node:util";
import { S_BAR } from "@clack/prompts";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { USER_OUTPUT } from "../log";
import { hint_message, Terminal } from "./terminal";

const text = vi.hoisted(() =>
  vi.fn<(options: { message: string }) => Promise<string>>(),
);
vi.mock("@clack/prompts", async (original) => ({
  ...(await original<object>()),
  text,
}));

it("wraps a hint on the prompt's guide below the unchanged label", () => {
  const hint =
    "Explain what went right. Mention the tests you ran and what a reviewer should check first.";
  const output = Object.assign(new PassThrough(), { columns: 40 });
  const [label, ...lines] = stripVTControlCharacters(
    hint_message("Notes · optional", hint, output),
  ).split("\n");
  expect(label).toBe("Notes · optional");
  expect(lines.length).toBeGreaterThan(2);
  for (const line of lines) {
    expect(line.startsWith(`${S_BAR}  `)).toBe(true);
    expect(line.length).toBeLessThanOrEqual(40);
  }
  expect(lines.map((line) => line.slice(3).trim()).join(" ")).toBe(hint);
});

it("hands Clack the label with its hint, or the label alone", async () => {
  text.mockResolvedValue("answer");
  const ask = (hint?: string) =>
    Effect.runPromise(
      Terminal.use((terminal) => terminal.text({ message: "Why", hint })).pipe(
        Effect.provide(Terminal.layer),
      ),
    );
  await expect(ask("Because")).resolves.toBe("answer");
  await expect(ask()).resolves.toBe("answer");
  expect(text.mock.calls.map(([options]) => options.message)).toEqual([
    hint_message("Why", "Because", USER_OUTPUT),
    "Why",
  ]);
  for (const [options] of text.mock.calls)
    expect(options).not.toHaveProperty("hint");
});
