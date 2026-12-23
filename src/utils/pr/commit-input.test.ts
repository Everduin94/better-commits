import { expect, it } from "vitest";
import { binding_issue, parse_pr_input } from "./commit-input";

const sha = "a".repeat(40);
const doc = {
  schema_version: 1,
  version: "1.2.3",
  tool: "better-commits",
  command: "commit",
  ok: true,
  dry_run: false,
  error: null,
  state: { type: "feat", body: "Planned body" },
  result: {
    branch: "feat/topic",
    committed: true,
    sha,
    message: "fix: actual\n\nSaved body",
    planned_message: "feat: planned",
  },
};

it("validates v1 commit metadata and uses the actual message", () => {
  const parsed = parse_pr_input(JSON.stringify(doc), false);
  if ("error" in parsed) throw new Error(parsed.error);
  expect(parsed.input.message).toBe("fix: actual\n\nSaved body");
  expect(binding_issue(parsed.input, "feat/topic", sha)).toBeUndefined();
  expect(binding_issue(parsed.input, "feat/topic", "b".repeat(40))).toContain(
    "SHA",
  );
  expect(binding_issue(parsed.input, "fix/topic", sha)).toContain(
    "feat/topic, not fix/topic",
  );
});

it("forwards upstream failures even when state and result are null", () => {
  expect(
    parse_pr_input(
      JSON.stringify({
        ...doc,
        ok: false,
        state: null,
        result: null,
        error: "No changes added\nHook detail",
      }),
      false,
    ),
  ).toEqual({
    error: "Upstream better-commits failed: No changes added\nHook detail",
  });
});

it("accepts planned messages only in dry runs, and still binds the branch", () => {
  const text = JSON.stringify({
    ...doc,
    dry_run: true,
    result: { ...doc.result, committed: false, sha: null, message: null },
  });
  expect(parse_pr_input(text, false)).toEqual({
    error: expect.stringContaining("Cannot create"),
  });
  const parsed = parse_pr_input(text, true);
  if ("error" in parsed) throw new Error(parsed.error);
  expect(parsed.input).toMatchObject({
    message: "feat: planned",
    dry_run: true,
    sha: null,
  });
  expect(binding_issue(parsed.input, "feat/topic", sha)).toBeUndefined();
  expect(binding_issue(parsed.input, "fix/topic", sha)).toBeDefined();
});

it.each([
  "not JSON {",
  `${JSON.stringify(doc)}\n${JSON.stringify(doc)}`,
  JSON.stringify({ ...doc, tool: "better-branch", command: "branch" }),
  JSON.stringify({ ...doc, schema_version: 2 }),
  JSON.stringify({ ...doc, result: null }),
  JSON.stringify({ ...doc, state: { ticket: 42 } }),
  JSON.stringify({ ...doc, result: { ...doc.result, sha: "deadbeef" } }),
  JSON.stringify({ ...doc, result: { ...doc.result, committed: false } }),
  JSON.stringify({ ...doc, result: { ...doc.result, message: null } }),
])("rejects invalid or unsupported input #%-", (text) => {
  expect(parse_pr_input(text, true)).toEqual({
    error: expect.stringContaining("v1 better-commits"),
  });
});
