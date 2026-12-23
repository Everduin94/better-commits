import { expect, it } from "vitest";
import { parse_pr_options } from "./options";

it.each([
  [["positional"], /Unexpected argument/],
  [["--typescript"], /Unknown flag/],
  [["--type", "--json"], /Missing value/],
  [["--type=feat", "--type", "fix"], /Duplicate flag/],
  [["--help", "-h"], /Duplicate flag/],
  [["--json=true"], /does not take a value/],
  [["--interactive", "--json"], /Drop --interactive/],
  [["--interactive", "--no-interactive"], /not both/],
  [["--template=../pull_request_template.md"], /repo-relative/],
  [["--template=/pull_request_template.md"], /repo-relative/],
  [["--type=two words"], /--type/],
  [["--title=one\ntwo"], /one line/],
  [["--draft", "--no-draft"], /not both/],
  [["--head=one:two:three"], /BRANCH or OWNER:BRANCH/],
  [["--repo=example"], /OWNER\/REPO/],
  [["--var-why", "--dry-run"], /Missing value/],
  [["--var-why=foo", "--var-why=bar"], /Duplicate flag/],
  [["--help", "--var-why=foo"], /describe/],
  [["--section-summary=foo", "--section-summary=bar"], /Duplicate flag/],
])("rejects invalid arguments %j", (args, message) => {
  expect(parse_pr_options(args).error).toMatch(message);
});

it("recognizes aliases and does not mistake a value for --json", () => {
  const parsed = parse_pr_options(["--title=--json", "-v", "-h"]);
  expect(parsed.error).toBeUndefined();
  expect([...parsed.flags]).toEqual(["version", "help"]);
  expect(parsed.values.get("title")).toBe("--json");
});

it("defers template flags, including an explicitly blank value", () => {
  const parsed = parse_pr_options([
    "--var-optional=",
    "--var-how-tested",
    "in CI",
    "--check-verification=Browser",
    "--check-verification",
    "Unit tests",
    "--section-1-example=some text",
  ]);
  expect(parsed.error).toBeUndefined();
  expect([...parsed.fields]).toEqual([
    ["--var-optional", [""]],
    ["--var-how-tested", ["in CI"]],
    ["--check-verification", ["Browser", "Unit tests"]],
    ["--section-1-example", ["some text"]],
  ]);
});
