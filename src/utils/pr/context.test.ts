import { parse } from "valibot";
import { expect, it } from "vitest";
import { CommitState, Config } from "../../valibot-state";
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

it.each([
  [
    "docs: document configuration",
    "docs",
    "stdin",
    null,
    null,
    "document configuration",
  ],
  [
    "Reword the persisted header",
    "feat",
    "branch_name",
    null,
    null,
    "Reword the persisted header",
  ],
  ["fix(app): original", "fix", "stdin", "DEMO-7", "app", "original"],
] as const)(
  "only reuses state-only metadata when the persisted subject matches (%s)",
  (message, type, type_source, ticket, scope, description) => {
    const config = parse(Config, { check_ticket: { add_to_title: false } });
    const resolved = resolve_pr_context(
      config,
      parse_pr_options([]),
      { ...local, branch: "feat/topic" },
      {
        dry_run: false,
        sha: local.head_sha,
        branch: "feat/topic",
        message,
        planned_subject: "fix(app): original",
        state: parse(CommitState, {
          type: "fix",
          title: "original",
          scope: "app",
          ticket: "DEMO-7",
        }),
      },
    );
    expect(resolved).toMatchObject({
      title: message,
      state: { type, type_source, ticket, scope },
      builtins: { description: { value: description } },
    });
  },
);

it("uses a bare numeric ticket from matching producer state", () => {
  const message = "docs: 3 configure the CLI";
  const resolved = resolve_pr_context(config, parse_pr_options([]), local, {
    dry_run: false,
    sha: local.head_sha,
    branch: local.branch,
    message,
    planned_subject: message,
    state: parse(CommitState, {
      type: "docs",
      title: "configure the CLI",
      ticket: "3",
    }),
  });
  expect(resolved).toMatchObject({
    title: message,
    state: { ticket: "3" },
    builtins: { description: { value: "configure the CLI" } },
  });
});
