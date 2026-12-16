import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { Commands } from "../services/commands";
import { validate_branch_name } from "../workflows/branch";
import { branch_component_error } from "./validate-branch-name";

function validate(branch: string) {
  return Effect.runPromise(
    validate_branch_name({ cwd: process.cwd(), git_options: [] }, branch).pipe(
      Effect.provide(Commands.layer),
    ),
  );
}

describe("validate_branch_name", () => {
  it("accepts valid branch names", async () => {
    expect(branch_component_error("feat/TAC-123-safe-branch")).toBeUndefined();
    await expect(validate("feat/TAC-123-safe-branch")).resolves.toBeUndefined();
  });

  it.each(["feat/a..b", "feat/done.", "feat/x:y"])(
    "rejects %s",
    async (branch_name) => {
      expect(branch_component_error(branch_name)).toContain(
        "is not a valid branch name",
      );
      await expect(validate(branch_name)).rejects.toThrow(
        "is not a valid branch name",
      );
    },
  );

  it("rejects branch shorthand", async () => {
    expect(branch_component_error("@{-1}")).toBeDefined();
    await expect(validate("@{-1}")).rejects.toThrow("[git-check-ref-format]");
  });
});
