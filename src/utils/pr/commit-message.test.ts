import { parse } from "valibot";
import { expect, it } from "vitest";
import { CommitState, Config } from "../../valibot-state";
import { build_commit_string } from "../build-commit-string";
import { parse_subject } from "./commit-message";

it.each(["start", "end", "before-colon", "beginning"] as const)(
  "parses subjects produced with ticket position %s",
  (title_position) => {
    for (const surround of ["", "[]", "()", "{}"] as const) {
      for (const scope of ["ui", ""]) {
        const config = parse(Config, {
          check_ticket: { title_position, surround },
        });
        const commit_state = parse(CommitState, {
          type: "✨ fix",
          scope,
          ticket: "DEMO-42",
          title: "support HTTP-2 requests",
          breaking_title: "New API",
        });
        const subject = build_commit_string({ commit_state, config }).split(
          "\n",
        )[0];
        expect(parse_subject(subject, config.check_ticket), subject).toEqual({
          type: "fix",
          scope,
          ticket: "DEMO-42",
          description: "support HTTP-2 requests",
        });
      }
    }
  },
);

it("falls back to a plain conventional header without guessing a ticket from prose or scope", () => {
  const config = parse(Config, {
    check_ticket: { title_position: "before-colon", surround: "[]" },
  });
  expect(
    parse_subject(
      "docs(HTTP-2): 📖 describe HTTP-2 support",
      config.check_ticket,
    ),
  ).toEqual({
    type: "docs",
    scope: "HTTP-2",
    description: "describe HTTP-2 support",
    ticket: "",
  });
  expect(
    parse_subject("feat(ui): 2 changes", {
      ...config.check_ticket,
      title_position: "start",
      add_to_title: false,
    }),
  ).toMatchObject({ description: "2 changes", ticket: "" });
});

it.each([
  [
    "start",
    "3 ways to configure the CLI",
    "#3 configure the CLI",
    "[3] configure the CLI",
  ],
  ["end", "configure Node 24", "configure the CLI #3", "configure the CLI [3]"],
] as const)(
  "keeps bare numbers in commit descriptions at the %s",
  (title_position, prose, marked, bracketed) => {
    const { check_ticket } = parse(Config, {
      check_ticket: { title_position },
    });
    expect(parse_subject(`docs: ${prose}`, check_ticket)).toMatchObject({
      description: prose,
      ticket: "",
    });
    expect(parse_subject(`docs: ${marked}`, check_ticket)).toMatchObject({
      description: "configure the CLI",
      ticket: "#3",
    });
    expect(
      parse_subject(`docs: ${bracketed}`, { ...check_ticket, surround: "[]" }),
    ).toMatchObject({ description: "configure the CLI", ticket: "3" });
  },
);
