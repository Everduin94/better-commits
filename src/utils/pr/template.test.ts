import { assert, expect, it } from "vitest";
import {
  apply_field_flags,
  field_answer,
  field_values,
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
    apply_field_flags(parsed.fields, new Map([["--var-how-tested", [raw]]])),
  ).toBeUndefined();
  expect(parsed.render()).toBe(`${raw} / ${raw} (): feat `);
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
  expect(parsed.render()).toBe(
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
  expect(parsed.render()).toBe(source.replace("{{real?}}", ""));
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
    expect(parsed.render()).toBe(`${example}\n\n\n`);
  },
);

it("warns once per invalid token, outside comments and code or escapes", () => {
  const source =
    "{{TICKET}} {{how-tested}} {{Why}} {{TICKET}}\n`{{Code}}` <!-- {{Comment}} --> \\{{Escape}}\n~~~\n{{Fence}}\n~~~\n";
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.render()).toBe(source);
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
    apply_field_flags(
      parsed.fields,
      new Map([["--var-head", ["not-our-head"]]]),
    ),
  ).toContain("read-only");
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([["--var-base", ["not-our-base"]]]),
    ),
  ).toContain("read-only");
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-type", ["docs"]]])),
  ).toContain("read-only");
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([
        ["--var-subject", ["text only"]],
        ["--var-description", [""]],
      ]),
    ),
  ).toBeUndefined();
  expect(parsed.render()).toBe("feat/topic  feat text only ");
});

it("treats object prototype names as custom fields", () => {
  const parsed = parse_template("{{constructor?}}", builtins);
  assert("fields" in parsed);
  expect(parsed.fields).toMatchObject([
    { name: "constructor", value: null, source: null },
  ]);
  expect(parsed.render()).toBe("");
});

it("finds a comment-only section and a named task list, preserving Markdown offsets", () => {
  const source = [
    "## 🚀 Context & background",
    "",
    "<!-- Guidance -->",
    "",
    "## Tests",
    "",
    "**Build / verify:**",
    "",
    "<!-- Pick what ran. -->",
    "- [X] Browser",
    "- [ ] Unit tests",
    "  - [ ] Nested row",
    "",
    "{{note?}}",
    "",
  ].join("\r\n");
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields.map(({ flag }) => flag)).toEqual([
    "--section-context-background",
    "--check-build-verify",
    "--var-note",
  ]);
  expect(parsed.fields[1]).toMatchObject({
    kind: "multiselect",
    value: ["Browser"],
    choices: ["Browser", "Unit tests"],
    source: "template",
  });
  expect(parsed.render()).toBe(source.replace("{{note?}}", ""));
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([
        ["--section-context-background", ["Why {{type}} changed"]],
        ["--check-build-verify", ["unit TESTS", "browser"]],
      ]),
    ),
  ).toBeUndefined();
  expect(parsed.render()).toBe(
    source
      .replace("## Tests", "Why {{type}} changed\r\n\r\n## Tests")
      .replace("- [ ] Unit tests", "- [x] Unit tests")
      .replace("{{note?}}", ""),
  );
});

it("keeps a top-level checklist together across nested rows and paragraphs", () => {
  const source =
    "## Testing\n\n- [x] Outer\n  - [ ] Nested\n\n  Explanation\n\n- [ ] Outer two\n";
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields).toMatchObject([
    {
      flag: "--check-testing",
      choices: ["Outer", "Outer two"],
      value: ["Outer"],
    },
  ]);
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([["--check-testing", ["Outer two"]]]),
    ),
  ).toBeUndefined();
  expect(parsed.render()).toBe(
    source
      .replace("[x] Outer", "[ ] Outer")
      .replace("[ ] Outer two", "[x] Outer two"),
  );
});

it("defaults the first guidance-only section to the commit body unless it has an active token", () => {
  const source =
    "## Summary\n\n<!-- Guidance -->\n\n## Context\n\n<!-- More guidance -->\n";
  const context = {
    ...builtins,
    body: field_answer("Body one\n\nBody two", "head_commit"),
  };
  const parsed = parse_template(source, context);
  assert("fields" in parsed);
  expect(parsed.fields).toMatchObject([
    {
      flag: "--section-summary",
      value: "Body one\n\nBody two",
      source: "body",
    },
    { flag: "--section-context", value: null, source: null },
  ]);
  expect(parsed.render()).toBe(
    source.replace("## Context", "Body one\n\nBody two\n\n## Context"),
  );
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([["--section-summary", ["Explicit"]]]),
    ),
  ).toBeUndefined();
  expect(parsed.render()).toBe(
    source.replace("## Context", "Explicit\n\n## Context"),
  );
  expect(
    apply_field_flags(parsed.fields, new Map([["--section-summary", [""]]])),
  ).toBeUndefined();
  expect(parsed.render()).toBe(source);
  for (const token of ["{{body}}", "{{body?}}"]) {
    const explicit = parse_template(`${token}\n\n${source}`, context);
    assert("fields" in explicit);
    expect(
      explicit.fields.find(({ flag }) => flag === "--section-summary")?.value,
    ).toBeNull();
    expect(explicit.render()).toBe(`Body one\n\nBody two\n\n${source}`);
  }
});

it.each(["---", "***", "___"])(
  "ends comment-only sections at a %s thematic break",
  (rule) => {
    const source = `## Additional context\n\n<!-- Guidance -->\n\n${rule}\n\n**Verified:**\n- [ ] Browser\n`;
    const parsed = parse_template(source, builtins);
    assert("fields" in parsed);
    expect(parsed.fields.map(({ flag }) => flag)).toEqual([
      "--section-additional-context",
      "--check-verified",
    ]);
    expect(
      apply_field_flags(
        parsed.fields,
        new Map([["--section-additional-context", ["Extra context"]]]),
      ),
    ).toBeUndefined();
    expect(parsed.render()).toBe(
      source.replace(rule, `Extra context\n\n${rule}`),
    );
  },
);

it("matches exact checklist labels after reordering and supports an explicit clear", () => {
  const select = new Map([["--check-verified", ["unit tests"]]]);
  for (const rows of [
    "- [x] Browser\n- [ ] Unit tests",
    "- [ ] Unit tests\n- [x] Browser",
  ]) {
    const parsed = parse_template(`## Verified\n${rows}`, builtins);
    assert("fields" in parsed);
    for (const invalid of [
      ["1"],
      ["Unit"],
      [" Unit tests"],
      ["Unit tests", "UNIT TESTS"],
      ["", "Unit tests"],
    ])
      expect(
        apply_field_flags(
          parsed.fields,
          new Map([["--check-verified", invalid]]),
        ),
      ).toContain("distinct exact labels");
    expect(apply_field_flags(parsed.fields, select)).toBeUndefined();
    expect(parsed.render()).toContain("- [x] Unit tests");
    expect(parsed.render()).toContain("- [ ] Browser");
    expect(
      apply_field_flags(parsed.fields, new Map([["--check-verified", [""]]])),
    ).toBeUndefined();
    expect(parsed.render()).not.toContain("[x]");
  }
});

it("keeps comments and code out of structural fields and puts text after the last guidance comment", () => {
  const source = [
    "## Routine",
    "Some prose",
    "",
    "## Nested",
    "```md",
    "## Hidden",
    "- [ ] Unchanged",
    "```",
    "",
    "## Blank",
    "",
    "## Context",
    "<!-- First -->",
    "<!--",
    "## Hidden",
    "- [ ] Also unchanged",
    "-->",
  ].join("\n");
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields.map(({ flag }) => flag)).toEqual(["--section-context"]);
  expect(
    apply_field_flags(
      parsed.fields,
      new Map([["--section-context", ["Details"]]]),
    ),
  ).toBeUndefined();
  expect(parsed.render()).toBe(`${source}\n\nDetails\n`);
});

it("only fills matching issue fields outside comments and fences", () => {
  const source = [
    "Demo ticket DEMO-??? is an example.",
    "- **Jira issue:** DEMO-???",
    "**Issue ID**: demo-???",
    "Ticket: DEMO-???",
    "- Ticket: DEMOS-???",
    "- Build: DEMO-???",
    "<!-- Ticket: DEMO-??? -->",
    "~~~",
    "- Issue: DEMO-???",
    "~~~",
    "- Ticket: DEMO-17",
  ].join("\n");
  const parsed = parse_template(source, {
    ...builtins,
    ticket: field_answer("#DEMO-42", "branch_name"),
  });
  assert("fields" in parsed);
  expect(parsed.fields).toEqual([]);
  expect(parsed.render()).toBe(
    source
      .replace("- **Jira issue:** DEMO-???", "- **Jira issue:** DEMO-42")
      .replace("**Issue ID**: demo-???", "**Issue ID**: DEMO-42")
      .replace("\nTicket: DEMO-???\n", "\nTicket: DEMO-42\n"),
  );
});

it("shows colliding slugs but refuses ambiguous flags and labels", () => {
  const source =
    "## Verify\n- [x] Unit\n\n## Verify!\n- [ ] Browser\n\n**Extra:**\n- [ ] Unit\n- [ ] UNIT\n";
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields.map(({ flag }) => flag)).toEqual([
    "--check-verify",
    "--check-verify",
    "--check-extra",
  ]);
  expect(field_values(parsed.fields)).toEqual({ "check-extra": [] });
  expect(
    apply_field_flags(parsed.fields, new Map([["--check-verify", ["Unit"]]])),
  ).toContain("Ambiguous flag");
  expect(
    apply_field_flags(parsed.fields, new Map([["--check-extra", ["Unit"]]])),
  ).toContain("distinct exact labels");
  expect(parsed.render()).toBe(source);
});

it("describes a field alone on its line from the comment right above it, leaving the body as written", () => {
  const source = [
    "## What went well",
    "",
    "<!-- explain what went right -->",
    "{{went_well}}",
    "",
    "## Risks",
    "<!--",
    "  What could break?",
    "\tWho should look?",
    "-->",
    "  {{ risks? }}  ",
    "<!-- Jira key -->",
    "{{ticket}}",
    "",
  ].join("\r\n");
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(
    parsed.fields.map(({ flag, description }) => [flag, description]),
  ).toEqual([
    ["--var-went-well", "explain what went right"],
    ["--var-risks", "What could break? Who should look?"],
    ["--var-ticket", "Jira key"],
  ]);
  expect(
    apply_field_flags(parsed.fields, new Map([["--var-went-well", ["Tests"]]])),
  ).toBeUndefined();
  expect(parsed.render()).toBe(
    source
      .replace("{{went_well}}", "Tests")
      .replace("{{ risks? }}", "")
      .replace("{{ticket}}", ""),
  );
});

it.each([
  ["a blank line", "<!-- hint -->\n\n{{why}}"],
  ["a heading", "<!-- hint -->\n## Why\n{{why}}"],
  ["a comment before the token", "<!-- hint --> {{why}}"],
  ["a comment after the token", "<!-- hint -->\n{{why}} <!-- note -->"],
  ["text by the token", "<!-- hint -->\nBecause {{why}}"],
  ["two tokens", "<!-- hint -->\n{{why}} {{other?}}"],
  ["two comments on a line", "<!-- a --> <!-- b -->\n{{why}}"],
  ["text by the comment", "<!-- hint --> text\n{{why}}"],
  ["a comment opened after text", "Text <!--\nhint -->\n{{why}}"],
  ["a nested opener", "<!-- a\n<!-- b -->\n{{why}}"],
  ["an escape", "\\<!-- hint -->\n{{why}}"],
  ["inline code", "`<!-- hint -->`\n{{why}}"],
  ["a fence", "~~~\n<!-- hint -->\n~~~\n{{why}}"],
  ["code in a list item's fence", "- ~~~\n  <!-- hint -->\n{{why}}"],
  ["a block quote", "> <!-- hint -->\n> {{why}}"],
  ["a commented-out token", "<!-- {{old}} -->\n{{why}}"],
  ["an empty comment", "<!--   -->\n{{why}}"],
  [
    "guidance sections and checklists",
    "## Context\n\n<!-- Guidance -->\n\n## Verified\n<!-- Pick -->\n- [ ] Unit",
  ],
])("does not describe a field with %s", (_case, source) => {
  const parsed = parse_template(source, builtins);
  assert("fields" in parsed);
  expect(parsed.fields).not.toHaveLength(0);
  for (const field of parsed.fields)
    expect(field).not.toHaveProperty("description");
});

it("uses the nearest comment and keeps a repeated field's hint only if its comments match", () => {
  const parsed = parse_template(
    "<!-- Older -->\n<!-- Nearest -->\n{{why}}\nSummary: {{why}}\n\n<!-- One -->\n{{risk?}}\n<!-- Two -->\n{{risk?}}\n\n<!-- Same -->\n{{note?}}\n<!-- Same -->\n{{note?}}\n",
    builtins,
  );
  assert("fields" in parsed);
  expect(
    parsed.fields.map(({ name, description }) => [name, description]),
  ).toEqual([
    ["why", "Nearest"],
    ["risk", undefined],
    ["note", "Same"],
  ]);
});

it("keeps descriptions to one bounded line of plain text", () => {
  const words = Array.from({ length: 100 }, (_, i) => `word${i}`);
  const parsed = parse_template(
    `<!-- Red \u001b[31m\u0007 text -->\n{{why}}\n<!--\n${words.join("\n")}\n-->\n{{long?}}\n`,
    builtins,
  );
  assert("fields" in parsed);
  const [control, long] = parsed.fields.map(({ description }) => description);
  expect(control).toBe("Red \uFFFD[31m\uFFFD text");
  assert(long);
  expect(Array.from(long).length).toBeLessThanOrEqual(300);
  expect(long).toMatch(/^word0 word1 .* word\d+…$/);
  expect(words).toEqual(expect.arrayContaining(long.slice(0, -1).split(" ")));
});
