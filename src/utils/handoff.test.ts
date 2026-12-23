import { assert, expect, it } from "vitest";
import { pr_handoff } from "./handoff";
import { field_answer, parse_template, type Builtins } from "./pr/template";

const empty = field_answer(null, null);
const builtins: Builtins = {
  type: field_answer("feat", "stdin"),
  head: field_answer("feat/topic", "git"),
  branch: field_answer("feat/topic", "git"),
  base: field_answer("main", "git"),
  scope: field_answer("app", "stdin"),
  ticket: empty,
  description: field_answer("add filters", "stdin"),
  subject: field_answer("feat(app): add filters", "stdin"),
  body: field_answer("Filter by owner.", "stdin"),
  closes: empty,
  breaking_title: empty,
  breaking_body: empty,
  deprecates_title: empty,
  deprecates_body: empty,
  custom_footer: empty,
};

function fields(template: string) {
  const parsed = parse_template(template, builtins);
  assert("fields" in parsed);
  return parsed.fields;
}

it("sorts template fields by what the next command still needs", () => {
  const template = [
    "{{type}} into {{base}}: {{scope}} {{ticket}}",
    "## Why",
    "{{why}}",
    "## Notes",
    "<!-- Anything else? -->",
    "## Tested",
    "- [ ] Unit tests",
    "- [x] Manual",
    "## Steps",
    "- [ ] None",
    "{{extra?}}",
  ].join("\n");
  expect(
    pr_handoff(fields(template), "feat(app): add filters", "feat", "main"),
  ).toEqual({
    command: "better-pull-request",
    stdin: "better-commits",
    error: null,
    inferred: [
      { flag: "--title", value: "feat(app): add filters" },
      { flag: "--type", value: "feat" },
      { flag: "--base", value: "main" },
      { flag: "--var-scope", value: "app" },
      { flag: "--section-notes", value: "Filter by owner." },
      {
        flag: "--check-tested",
        value: ["Manual"],
        choices: ["Unit tests", "Manual"],
        repeatable: true,
      },
    ],
    required: [{ flag: "--var-why" }],
    optional: [
      { flag: "--var-ticket" },
      { flag: "--check-steps", choices: ["None"], repeatable: true },
      { flag: "--var-extra" },
    ],
  });
});

it("leaves out flags that can't select one field or label", () => {
  const template = [
    "## Notes",
    "<!-- one -->",
    "## Notes",
    "<!-- two -->",
    "## Checks",
    "- [ ] Ran it",
    "- [ ] ran it",
    "{{body}}",
  ].join("\n");
  expect(pr_handoff(fields(template), "add filters", null, null)).toEqual({
    command: "better-pull-request",
    stdin: "better-commits",
    error: null,
    inferred: [
      { flag: "--title", value: "add filters" },
      { flag: "--var-body", value: "Filter by owner." },
    ],
    required: [],
    optional: [],
  });
});
