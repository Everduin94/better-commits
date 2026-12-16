import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { ensure_staged_changes } from "./git";
import { CommandError } from "./services/commands";
import { fake_services, git_output, repo } from "./test/fake-services";

describe("ensure_staged_changes", () => {
  it("recognizes a change without writing a diagnostic or forcing exit", async () => {
    const fake = fake_services();
    fake.git.mockReturnValue(Effect.succeed(git_output(1)));
    await expect(
      fake.run(ensure_staged_changes(repo)),
    ).resolves.toBeUndefined();
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
      "diff",
      "--cached",
      "--quiet",
      "--ignore-submodules=none",
    ]);
    expect(fake.terminal.log).not.toHaveBeenCalled();
  });

  it("returns the legacy no-changes message and human exit code as a typed failure", async () => {
    const fake = fake_services();
    fake.git.mockReturnValue(Effect.succeed(git_output(0)));
    const result = await fake.run(Effect.result(ensure_staged_changes(repo)));
    expect(result).toMatchObject({
      failure: {
        message:
          'no changes added to commit (use "git add" and/or "git commit -a")',
        human_exit_code: 0,
      },
    });
  });

  it("distinguishes failed Git from a clean index", async () => {
    const fake = fake_services();
    fake.git.mockReturnValue(
      Effect.fail(new CommandError({ message: "git not found" })),
    );
    await expect(fake.run(ensure_staged_changes(repo))).rejects.toThrow(
      "Failed to check staged changes: git not found",
    );
  });
});
