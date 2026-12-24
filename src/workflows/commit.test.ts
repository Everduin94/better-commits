import { Effect } from "effect";
import { parse } from "valibot";
import { beforeEach, describe, expect, it } from "vitest";
import { Cancelled } from "../services/terminal";
import {
  fake_services,
  git_output,
  human,
  repo,
  scripting,
} from "../test/fake-services";
import { Config } from "../valibot-state";
import { run_commit } from "./commit";

const sha = "32b47164b342ca28fab1760b1a829e5370d27ba2";
const planned = 'feat(cli): keep $HOME and "quotes"';
const actual = "feat(cli): updated by hook\n\nHooked: yes";
const input = { type: "feat", scope: "cli", title: 'keep $HOME and "quotes"' };
const scopes = { options: [{ value: "app" }, { value: "cli" }] };
const default_config = parse(Config, { commit_scope: scopes });
let fake: ReturnType<typeof fake_services>;

beforeEach(() => {
  fake = fake_services();
  fake.git.mockImplementation((_repo, args) => {
    if (args.includes("diff")) return Effect.succeed(git_output(1));
    if (args.includes("show"))
      return Effect.succeed(git_output(0, `${sha}\0${actual}\n`));
    if (args.includes("--show-current"))
      return Effect.succeed(git_output(0, "main\n"));
    return Effect.succeed(
      git_output(0, "[main 32b4716] feat(cli): updated by hook\n"),
    );
  });
});

describe("commit JSON result", () => {
  it("runs Git with literal arguments and returns the persisted message and full object ID", async () => {
    const config = parse(Config, {
      commit_scope: scopes,
      confirm_with_editor: true,
      overrides: { shell: "/bin/bash" },
    });
    const repository = {
      ...repo,
      git_options: ["--git-dir=/repo with space/.git"],
    };
    const program = run_commit(config, input, repository, scripting);
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.terminal.note).not.toHaveBeenCalled();

    const outcome = await fake.run(program);
    expect(outcome.error).toBeUndefined();
    expect(outcome.result).toMatchObject({
      message: actual,
      planned_message: planned,
      committed: true,
      sha,
      branch: "main",
      git_argv: ["git", ...repository.git_options, "commit", "-m", planned],
      git_cwd: repo.cwd,
      output: "[main 32b4716] feat(cli): updated by hook",
    });
    expect(fake.git).toHaveBeenNthCalledWith(
      3,
      repository,
      ["commit", "-m", planned],
      "capture",
      undefined,
    );
    expect(fake.terminal.note).toHaveBeenCalledWith(
      expect.stringContaining("keep $HOME"),
      "Commit Preview",
    );
    expect(fake.terminal.confirm).not.toHaveBeenCalled();
    expect(fake.cache.get).not.toHaveBeenCalled();
    expect(fake.cache.clear).not.toHaveBeenCalled();
    expect(fake.cache.set).not.toHaveBeenCalled();
  });

  it("returns the planned commit in a dry run and doesn't read commit metadata", async () => {
    const outcome = await fake.run(
      run_commit(default_config, input, repo, { ...scripting, dry_run: true }),
    );
    expect(outcome.error).toBeUndefined();
    expect(outcome.result).toMatchObject({
      committed: false,
      planned_message: planned,
      preview: { theme: "default", ansi: expect.stringContaining("\u001b[") },
      git_argv: expect.arrayContaining(["--dry-run", "--porcelain"]),
    });
    expect(fake.git.mock.calls.map(([, args]) => args[0])).not.toContain(
      "show",
    );
  });

  it("keeps diagnostics and the plan when Git rejects the commit", async () => {
    fake.git
      .mockReturnValueOnce(Effect.succeed(git_output(0, "main\n")))
      .mockReturnValueOnce(Effect.succeed(git_output(1)))
      .mockReturnValueOnce(Effect.succeed(git_output(37, "", "hook failed\n")));
    const outcome = await fake.run(
      run_commit(default_config, input, repo, scripting),
    );
    expect(outcome.error?.message).toBe(
      "Commit failed: Git exited with status 37",
    );
    expect(outcome.result).toMatchObject({
      committed: false,
      planned_message: planned,
      stderr: "hook failed",
    });
    expect(fake.terminal.diagnostic).toHaveBeenCalledWith("hook failed\n");
    expect(fake.git).toHaveBeenCalledTimes(3);
  });

  it("keeps the completed action when reading commit metadata fails", async () => {
    fake.git
      .mockReturnValueOnce(Effect.succeed(git_output(0, "main\n")))
      .mockReturnValueOnce(Effect.succeed(git_output(1)))
      .mockReturnValueOnce(Effect.succeed(git_output(0)))
      .mockReturnValueOnce(Effect.succeed(git_output(128)));
    const outcome = await fake.run(
      run_commit(default_config, input, repo, scripting),
    );
    expect(outcome.error?.message).toContain("Commit succeeded");
    expect(outcome.result).toMatchObject({
      committed: true,
      planned_message: planned,
    });
    expect(
      fake.git.mock.calls.filter(([, args]) => args[0] === "commit"),
    ).toHaveLength(1);
  });

  it.each([
    [0, "no changes added to commit"],
    [128, "Failed to check staged changes"],
  ])("doesn't commit on staged probe status %d", async (status, message) => {
    fake.git
      .mockReturnValueOnce(Effect.succeed(git_output(0, "main\n")))
      .mockReturnValueOnce(Effect.succeed(git_output(status)));
    const outcome = await fake.run(
      run_commit(default_config, input, repo, scripting),
    );
    expect(outcome.error?.message).toContain(message);
    expect(outcome.result).toBeUndefined();
    expect(fake.git).toHaveBeenCalledTimes(2);
    expect(fake.terminal.note).not.toHaveBeenCalled();
  });
});

describe("commit human path", () => {
  const minimal = {
    check_status: false,
    commit_type: { enable: false },
    commit_scope: { enable: false },
    check_ticket: { infer_ticket: false, confirm_ticket: false },
    commit_body: { enable: false },
    commit_footer: { enable: false },
  };

  it("keeps the editor and configured shell for a human confirmation", async () => {
    const config = parse(Config, {
      ...minimal,
      confirm_with_editor: true,
      overrides: { shell: "/bin/bash" },
    });
    const outcome = await fake.run(
      run_commit(config, input, repo, { ...human, interactive: true }),
    );
    expect(outcome.result?.committed).toBe(true);
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(
      repo,
      ["commit", "-m", planned, "--edit"],
      "terminal",
      "/bin/bash",
    );
    expect(fake.terminal.note).not.toHaveBeenCalled();
    expect(fake.terminal.confirm).not.toHaveBeenCalled();
    expect(fake.cache.clear).not.toHaveBeenCalled();
  });

  it("leaves the JSON preview out of human mode", async () => {
    const outcome = await fake.run(
      run_commit(parse(Config, minimal), input, repo, {
        ...human,
        interactive: true,
      }),
    );
    expect(outcome.result?.preview).toBeNull();
  });

  it("does not mutate or clear the cache after a cancelled confirmation", async () => {
    fake.terminal.confirm.mockReturnValue(Effect.fail(new Cancelled()));
    const result = await fake.run(
      Effect.result(
        run_commit(parse(Config, minimal), input, repo, {
          ...human,
          interactive: true,
        }),
      ),
    );
    expect(result).toMatchObject({ failure: { _tag: "Cancelled" } });
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.cache.clear).not.toHaveBeenCalled();
  });

  it("retains a cached username when resetting the rest of the cache", async () => {
    fake.cache.get.mockReturnValue(Effect.succeed("cached-user"));
    const outcome = await fake.run(
      run_commit(default_config, input, repo, human),
    );
    expect(outcome.result?.committed).toBe(true);
    expect(fake.cache.get).toHaveBeenCalledExactlyOnceWith("username");
    expect(fake.cache.clear).toHaveBeenCalledOnce();
    expect(fake.cache.set).toHaveBeenCalledExactlyOnceWith(
      "username",
      "cached-user",
    );
  });
});
