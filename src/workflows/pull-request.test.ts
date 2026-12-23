import { Effect } from "effect";
import { beforeEach, expect, it } from "vitest";
import { pull_request_program } from "../cli/pull-request-command";
import { Cancelled, PromptError } from "../services/terminal";
import { fake_services, git_output, repo } from "../test/fake-services";
import { parse_pr_options } from "../utils/pr/options";

const invocation = {
  cwd: Effect.succeed(repo.cwd),
  home: "/home/test",
  package_json: "/tool/package.json",
};
const sha = "a".repeat(40);
let fake: ReturnType<typeof fake_services>;

beforeEach(() => {
  fake = fake_services();
  fake.git.mockImplementation((_repo, args) => {
    if (args[0] === "rev-parse" && args[1] === "--show-toplevel")
      return Effect.succeed(git_output(0, `${repo.cwd}\n`));
    if (args[0] === "for-each-ref") return Effect.succeed(git_output(0));
    if (args[0] === "branch")
      return Effect.succeed(git_output(0, "feat/topic\n"));
    if (args[0] === "show")
      return Effect.succeed(
        git_output(0, "feat(cli): DEMO-42 add parser\n\nCommit body\n"),
      );
    if (args.includes("refs/heads/feat/topic^{commit}"))
      return Effect.succeed(git_output(0, `${sha}\n`));
    return Effect.succeed(git_output(1));
  });
});

function run(...args: string[]) {
  return fake.run(pull_request_program(invocation, parse_pr_options(args)));
}

it("previews then offers a default-No confirm without calling gh on decline", async () => {
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.confirm.mockReturnValue(Effect.succeed(false));
  expect(await run()).toEqual({ exit_code: 0 });
  expect(fake.terminal.banner).toHaveBeenCalledOnce();
  expect(fake.terminal.note).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining(
      "feat/topic → (repo default branch)\nDraft: No\nTemplate: (none)\n\nCommit body",
    ),
    "PR Preview",
  );
  expect(fake.terminal.note.mock.invocationCallOrder[0]).toBeLessThan(
    fake.terminal.confirm.mock.invocationCallOrder[0],
  );
  expect(fake.terminal.confirm).toHaveBeenCalledExactlyOnceWith(
    "Create pull request?",
    false,
  );
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("warns about the missing cached remote ref and prints a safe rerun after gh fails", async () => {
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.create_pr.mockReturnValue(
    Effect.succeed(git_output(1, "", "head missing")),
  );
  expect(await run("--title=Don't expand $HOME")).toEqual({ exit_code: 1 });
  expect(fake.terminal.log).toHaveBeenCalledWith(
    "info",
    expect.stringContaining(
      "No cached remote branch for feat/topic; push it first if needed.",
    ),
  );
  expect(fake.terminal.log.mock.invocationCallOrder[0]).toBeLessThan(
    fake.terminal.confirm.mock.invocationCallOrder[0],
  );
  expect(fake.terminal.diagnostic).toHaveBeenCalledWith(
    expect.stringContaining(
      String.raw`better-pull-request --title='Don'\''t expand $HOME' --head='feat/topic' --type='feat' --no-draft`,
    ),
  );
  expect(fake.create_pr).toHaveBeenCalledOnce();
});

it("reports defects and prompt failures without calling them Git or argument errors", async () => {
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.confirm.mockReturnValue(
    Effect.fail(new PromptError({ message: "Terminal closed early" })),
  );
  expect(await run()).toEqual({ exit_code: 1 });
  expect(fake.terminal.log).toHaveBeenCalledWith(
    "error",
    "Terminal closed early",
  );
  fake.files.list_directory.mockReturnValue(Effect.die("test defect"));
  expect(await run("--json", "--dry-run")).toMatchObject({
    exit_code: 1,
    stdout: { error_code: "INTERNAL_ERROR" },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("stops if the confirmation is cancelled", async () => {
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.confirm.mockReturnValue(Effect.fail(new Cancelled()));
  expect(await run()).toEqual({ exit_code: 0 });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("does not call gh, generate config, use the cache or confirm a dry run", async () => {
  fake.terminal.can_prompt.mockReturnValue(true);
  expect(await run("--dry-run")).toEqual({ exit_code: 0 });
  expect(fake.terminal.note).toHaveBeenCalledOnce();
  expect(fake.terminal.confirm).not.toHaveBeenCalled();
  expect(fake.files.write_text).not.toHaveBeenCalled();
  expect(fake.cache.get).not.toHaveBeenCalled();
  expect(fake.cache.set).not.toHaveBeenCalled();
  expect(fake.cache.clear).not.toHaveBeenCalled();
  expect(fake.create_pr).not.toHaveBeenCalled();
});
