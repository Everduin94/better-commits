import { parse } from "valibot";
import { expect, it } from "vitest";
import { Config } from "../../valibot-state";
import { resolve_pr_context, type LocalPrContext } from "./context";
import { parse_pr_options } from "./options";

const config = parse(Config, {});
const local: LocalPrContext = {
  branch: "feat/DEMO-13-ui-task",
  head: "feat/DEMO-13-ui-task",
  base: null,
  head_sha: "a".repeat(40),
  compare: null,
  message: "fix(ui): DEMO-42 saved subject\n\nSaved body",
  message_source: "branch_commits",
  warnings: [],
};

it.each([
  [[], {}, "fix", "branch_commits", "fix(ui): DEMO-42 saved subject", true],
  [["--type=docs", "--title=My title"], {}, "docs", "flag", "My title", false],
  [[], { message: "WIP" }, "feat", "branch_name", "WIP", false],
  [[], { message: "", branch: "topic" }, null, null, "topic", false],
] as const)(
  "resolves type and title precedence (%j, %j)",
  (argv, overrides, type, type_source, title, warn) => {
    const resolved = resolve_pr_context(config, parse_pr_options(argv), {
      ...local,
      ...overrides,
    });
    expect(resolved).toMatchObject({ state: { type, type_source }, title });
    expect(
      resolved.warnings.some((warning) =>
        warning.includes("Branch name suggests"),
      ),
    ).toBe(warn);
  },
);

it("uses a configured ticket position instead of a ticket-like word in the message", () => {
  const config = parse(Config, { check_ticket: { title_position: "end" } });
  const message = "fix(ui): support HTTP-2 requests DEMO-8";
  expect(
    resolve_pr_context(config, parse_pr_options([]), { ...local, message }),
  ).toMatchObject({
    state: { ticket: "DEMO-8", scope: "ui" },
    title: message,
    builtins: { description: { value: "support HTTP-2 requests" } },
  });
});
