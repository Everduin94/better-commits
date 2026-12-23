import { assert, expect, it } from "vitest";
import {
  apply_field_flags,
  field_answer,
  parse_template,
  type Builtins,
} from "./template";

const builtins: Builtins = {
  type: field_answer("feat", "branch_commits"),
  head: field_answer("feat/topic", "git"),
  branch: field_answer("feat/topic", "git"),
  base: field_answer(null, null),
  scope: field_answer(null, null),
  ticket: field_answer(null, null),
  description: field_answer("new parser", "branch_commits"),
  subject: field_answer("feat: new parser", "branch_commits"),
  body: field_answer(null, null),
  closes: field_answer(null, null),
  breaking_title: field_answer(null, null),
  breaking_body: field_answer(null, null),
  deprecates_title: field_answer(null, null),
  deprecates_body: field_answer(null, null),
  custom_footer: field_answer(null, null),
};

it("declares one field per snake_case name and inserts raw values once", () => {
  const parsed = parse_template(
    "{{ how_tested }} / {{how_tested}} ({{ notes? }}): {{type}} {{ticket}}",
    builtins,
  );
  assert("fields" in parsed);
  expect(
    parsed.fields.map(({ name, flag, required }) => [name, flag, required]),
  ).toEqual([
    ["how_tested", "--var-how-tested", true],
    ["notes", "--var-notes", false],
    ["type", null, false],
    ["ticket", "--var-ticket", false],
  ]);
  const raw = "**result** {{type}} $(touch test)";
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-how-tested", raw]])),
  ).toBeUndefined();
  expect(parsed.render(parsed.fields)).toBe(`${raw} / ${raw} (): feat `);
});

it("skips backtick and tilde fences, comments and literal escapes without changing line endings", () => {
  const source = [
    "\uFEFF<!-- {{silent}}",
    "{{inside}} --> {{visible?}} <!-- {{more}} -->",
    "````md",
    "{{blocked}}",
    "```",
    "{{still_blocked}}",
    "````",
    "~~~",
    "{{also_blocked}}",
    "~~~",
    "\\{{ literal }} {{{triple}}} {{bad-name}}",
    "{{<!-- comment -->not_a_token}}",
    "",
  ].join("\r\n");
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields.map(({ name }) => name)).toEqual(["visible"]);
  expect(parsed.render(parsed.fields)).toBe(
    source
      .replace("{{visible?}}", "")
      .replace("\\{{ literal }}", "{{ literal }}"),
  );
});

it("leaves list-contained and blockquoted fenced examples intact", () => {
  const source =
    "- Example:\n    ```md\n    {{list_example}}\n    ```\n\n> ~~~md\n> {{quote_example}}\n> ~~~\n\n- ```\n  {{inline_fence}}\n  ```\n\n{{real?}}\n";
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields.map(({ name }) => name)).toEqual(["real"]);
  expect(parsed.render(parsed.fields)).toBe(source.replace("{{real?}}", ""));
});

it.each(["`<!--`", "\\<!--", "`` Code\n<!--\nend of code ``"])(
  "does not open a comment in %j",
  (example) => {
    const source = `${example}\n\n{{required}}\n`;
    const parsed = parse_template(source, builtins);
    assert("fields" in parsed);
    expect(parsed.fields.map(({ name, required }) => [name, required])).toEqual(
      [["required", true]],
    );
    expect(parsed.render(parsed.fields)).toBe(`${example}\n\n\n`);
  },
);

it("warns once per invalid token, outside comments and code or escapes", () => {
  const source =
    "{{TICKET}} {{how-tested}} {{Why}} {{TICKET}}\n`{{Code}}` <!-- {{Comment}} --> \\{{Escape}}\n~~~\n{{Fence}}\n~~~\n";
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.render(parsed.fields)).toBe(source);
  expect(parsed.fields).toEqual([]);
  expect(parsed.warnings).toEqual([
    "{{TICKET}} isn't a field: names are lowercase snake_case ({{ticket}}).",
    "{{how-tested}} isn't a field: names are lowercase snake_case ({{how_tested}}).",
    "{{Why}} isn't a field: names are lowercase snake_case ({{why}}).",
  ]);
});

it.each(["{{why}} {{why?}}", "{{ticket?}} {{ticket}}"])(
  "rejects conflicting declarations: %s",
  (source) => {
    expect(parse_template(source, builtins)).toEqual({
      error: expect.stringContaining("Conflicting"),
    });
  },
);

it("allows inferred text overrides but not request identity overrides", () => {
  const parsed = parse_template(
    "{{head}} {{base?}} {{type}} {{subject}} {{description}}",
    builtins,
  );
  assert("fields" in parsed);
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-head", "not-our-head"]])),
  ).toContain("read-only");
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-base", "not-our-base"]])),
  ).toContain("read-only");
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-type", "docs"]])),
  ).toContain("read-only");
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([
        ["--var-subject", "text only"],
        ["--var-description", ""],
      ]),
    ),
  ).toBeUndefined();
  expect(parsed.render(parsed.fields)).toBe("feat/topic  feat text only ");
});

it("treats object prototype names as custom fields", () => {
  const parsed = parse_template("{{constructor?}}", builtins);
  assert("fields" in parsed);
  expect(parsed.fields).toMatchObject([
    { name: "constructor", value: null, source: null },
  ]);
  expect(parsed.render(parsed.fields)).toBe("");
});
