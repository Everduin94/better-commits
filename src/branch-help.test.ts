import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vitest";
import { parse } from "valibot";
import { format_branch_help } from "./branch-help";
import { Config } from "./valibot-state";

describe("format_branch_help", () => {
  it("shows the current branch with the inferred type, scope and ticket", () => {
    const output = stripVTControlCharacters(
      format_branch_help(
        parse(Config, {}),
        "repository",
        "1.2.3",
        "everduin94/feat/ABC-123-app-parser",
      ),
    );
    expect(output).toContain("better-branch v1.2.3");
    expect(output).toContain("everduin94/feat/ABC-123-app-parser");
    expect(output).toContain("feat");
    expect(output).toContain("ABC-123");
    expect(output).toContain("repository");
    expect(output).toContain("--dry-run");
  });

  it("falls back to a placeholder branch when Git could not report one", () => {
    const output = format_branch_help(parse(Config, {}), "none", "1.2.3", "");
    expect(output).toContain("(none)");
    expect(output).toContain("Unknown");
    expect(output).toContain("none");
  });

  it("says inference is disabled when the config turns it off", () => {
    const config = parse(Config, {
      check_ticket: { infer_ticket: false },
      commit_scope: { infer_scope_from_branch: false },
    });
    const output = format_branch_help(config, "global", "1.2.3", "");
    expect(output).toContain("Infer Disabled");
  });
});
