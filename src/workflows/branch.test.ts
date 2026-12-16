import { Effect } from "effect";
import { parse } from "valibot";
import { beforeEach, describe, expect, it } from "vitest";
import type { BranchData } from "../model";
import { CommandError } from "../services/commands";
import { FileError } from "../services/files";
import {
  fake_services,
  git_output,
  human,
  repo,
  scripting,
} from "../test/fake-services";
import { Config } from "../valibot-state";
import { run_branch } from "./branch";

const input = {
  type: "feat",
  description: "add-parser",
  checkout: "branch",
} as const;
const ticket_input = { ...input, ticket: "TAC-123", scope: "cli" };
const dry = { ...human, dry_run: true };
let fake: ReturnType<typeof fake_services>;

beforeEach(() => {
  fake = fake_services();
  fake.git.mockImplementation((_repo, args) => {
    if (args[0] === "check-ref-format")
      return Effect.succeed(git_output(0, args[2] + "\n"));
    return Effect.succeed(git_output(args[0] === "show-ref" ? 1 : 0));
  });
  fake.hook.mockReturnValue(Effect.succeed(git_output()));
});

function run(
  config: Record<string, unknown> = {},
  state: Partial<BranchData> = input,
  mode = human,
  context = repo,
) {
  return fake.run(
    run_branch(
      parse(Config, {
        commit_scope: { options: [{ value: "app" }, { value: "cli" }] },
        ...config,
      }),
      state,
      context,
      mode,
    ),
  );
}

const sq = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`;

function command_calls() {
  return fake.git.mock.calls.map(([, args]) => args[0]);
}

function logged_info() {
  return fake.terminal.log.mock.calls
    .filter(([level]) => level === "info")
    .map(([, message]) => message);
}

describe("branch workflow", () => {
  it("does not create a worktree during dry run", async () => {
    await run(
      { worktrees: { base_path: "../worktrees" } },
      { ...ticket_input, checkout: "worktree" },
      dry,
    );
    expect(command_calls()).toEqual(["check-ref-format", "show-ref"]);
    expect(fake.git).toHaveBeenNthCalledWith(2, repo, [
      "show-ref",
      "--verify",
      "--quiet",
      "refs/heads/feat/TAC-123-cli-add-parser",
    ]);
    expect(logged_info()).toContain(
      "Dry run: git worktree add -b feat/TAC-123-cli-add-parser ../worktrees/repo-TAC-123-add-parser",
    );
    expect(fake.hook).not.toHaveBeenCalled();
  });

  it("renders only the selected pre/post templates in order in a dry run", async () => {
    await run(
      {
        branch_pre_commands: ["echo pre {{TICKET}}"],
        branch_post_commands: ["echo post {{TYPE}}/{{TICKET}}"],
        worktree_pre_commands: ["echo worktree-pre {{TICKET}}"],
        worktree_post_commands: ["echo worktree-post {{SCOPE}}"],
      },
      { ...input, ticket: "TAC-123" },
      dry,
    );
    expect(command_calls()).toEqual(["check-ref-format", "show-ref"]);
    expect(fake.hook).not.toHaveBeenCalled();
    expect(logged_info()).toEqual([
      `Dry run: echo pre ${sq("TAC-123")}`,
      "Dry run: git checkout -b feat/TAC-123-add-parser",
      `Dry run: echo post ${sq("feat")}/${sq("TAC-123")}`,
    ]);
  });

  it("renders worktree templates, including empty values", async () => {
    await run(
      {
        worktree_pre_commands: ["echo worktree-pre {{TICKET}}"],
        worktree_post_commands: ["echo worktree-post [{{SCOPE}}]"],
      },
      { ...input, ticket: "TAC-123", checkout: "worktree" },
      dry,
    );
    expect(logged_info()).toContain(
      `Dry run: echo worktree-pre ${sq("TAC-123")}`,
    );
    expect(logged_info()).toContain(`Dry run: echo worktree-post [${sq("")}]`);
  });

  it("escapes shell metacharacters and embedded quotes in worktree's dry-run display", async () => {
    const value = "AVF-123'; echo $(printf unwanted)";
    await run(
      { worktree_pre_commands: ["echo worktree-pre {{TICKET}}"] },
      { ...input, ticket: value, checkout: "worktree" },
      dry,
    );
    expect(logged_info()).toContain(`Dry run: echo worktree-pre ${sq(value)}`);
    expect(fake.hook).not.toHaveBeenCalled();
  });

  it("stops at a failed pre-hook, retaining its command and underlying diagnostic", async () => {
    fake.hook.mockReturnValueOnce(
      Effect.fail(new CommandError({ message: "boom" })),
    );
    const outcome = await run(
      {
        branch_pre_commands: ["runScript({{TICKET}})", "next"],
        branch_post_commands: ["echo post {{TICKET}}"],
      },
      ticket_input,
    );
    expect(outcome.error?.message).toContain(
      `Something went wrong when executing pre-commands: runScript(${sq("TAC-123")})\nboom`,
    );
    expect(fake.hook).toHaveBeenCalledExactlyOnceWith(
      repo.cwd,
      expect.objectContaining({
        template: "runScript({{TICKET}})",
        values: expect.objectContaining({ TICKET: "TAC-123" }),
      }),
      "inherit",
      undefined,
    );
    expect(command_calls()).toEqual(["check-ref-format"]);
    expect(outcome.result).toBeUndefined();
  });

  it.each(["runScript({{TIKCET}})", "echo {{ticket}} {{ TICKET }}"])(
    "passes unknown/lowercase/padded templates unchanged: %s",
    async (template) => {
      const outcome = await run(
        { branch_pre_commands: [template] },
        ticket_input,
      );
      expect(outcome.error).toBeUndefined();
      expect(fake.hook).toHaveBeenCalledExactlyOnceWith(
        repo.cwd,
        expect.objectContaining({ template }),
        "inherit",
        undefined,
      );
    },
  );

  it("passes git-dir and work-tree as literal arguments", async () => {
    const context = {
      cwd: repo.cwd,
      git_options: ["--git-dir=/tmp/my repo/.git", "--work-tree=/tmp/my repo"],
    };
    const outcome = await run(
      {},
      { ...input, description: "safe-branch" },
      human,
      context,
    );
    expect(fake.git).toHaveBeenNthCalledWith(
      3,
      context,
      ["checkout", "-b", "feat/safe-branch"],
      "terminal",
    );
    expect(outcome.result?.git_argv).toEqual([
      "git",
      ...context.git_options,
      "checkout",
      "-b",
      "feat/safe-branch",
    ]);
  });

  it("returns nonzero status when branch validation fails", async () => {
    fake.git.mockReturnValueOnce(
      Effect.succeed(
        git_output(128, "", "fatal: 'feat/a..b' is not a valid branch name"),
      ),
    );
    const outcome = await run({}, { ...input, description: "a..b" });
    expect(outcome.error).toMatchObject({
      human_exit_code: 1,
      message: expect.stringContaining("not a valid branch name"),
    });
    expect(command_calls()).toEqual(["check-ref-format"]);
    expect(fake.hook).not.toHaveBeenCalled();
  });

  it.each([
    ["branch", "Failed to checkout branch 'feat/safe-branch'"],
    ["worktree", "Failed to create worktree '../worktrees/repo-safe-worktree'"],
  ] as const)(
    "returns nonzero status when creating %s fails",
    async (checkout, message) => {
      fake.git
        .mockReturnValueOnce(
          Effect.succeed(git_output(0, `feat/safe-${checkout}\n`)),
        )
        .mockReturnValueOnce(Effect.succeed(git_output(1)))
        .mockReturnValueOnce(Effect.succeed(git_output(128)));
      const outcome = await run(
        { worktrees: { base_path: "../worktrees" } },
        { ...input, description: `safe-${checkout}`, checkout },
      );
      expect(outcome.error).toMatchObject({ human_exit_code: 1, message });
    },
  );
});

describe("branch JSON result", () => {
  it.each([true, false])(
    "reports actual branch creation (new branch: %s)",
    async (is_new) => {
      fake.git
        .mockReturnValueOnce(Effect.succeed(git_output(0, "feat/add-parser\n")))
        .mockReturnValueOnce(Effect.succeed(git_output(is_new ? 1 : 0)));
      const args = is_new
        ? ["checkout", "-b", "feat/add-parser"]
        : ["checkout", "feat/add-parser"];
      const outcome = await run({}, input, scripting);
      expect(outcome.error).toBeUndefined();
      expect(outcome.result).toMatchObject({
        branch: "feat/add-parser",
        created: is_new,
        would_create_branch: is_new,
        worktree_created: false,
        worktree_path: null,
        git_argv: ["git", ...args],
        git_cwd: repo.cwd,
      });
      expect(fake.git).toHaveBeenNthCalledWith(3, repo, args, "capture");
    },
  );

  it("plans branch creation and does not run checkout in a dry run", async () => {
    const outcome = await run({}, input, { ...scripting, dry_run: true });
    expect(outcome.error).toBeUndefined();
    expect(outcome.result).toMatchObject({
      created: false,
      would_create_branch: true,
    });
    expect(command_calls()).toEqual(["check-ref-format", "show-ref"]);
  });

  it("fails validation before Git can inspect or mutate refs, or run hooks", async () => {
    fake.git.mockReturnValueOnce(
      Effect.succeed(git_output(128, "", "invalid ref")),
    );
    const outcome = await run(
      { branch_pre_commands: ["pre"] },
      input,
      scripting,
    );
    expect(outcome.error?.message).toContain("[git-check-ref-format]");
    expect(command_calls()).toEqual(["check-ref-format"]);
    expect(fake.hook).not.toHaveBeenCalled();
  });

  it("does not treat a failed show-ref probe as a missing branch", async () => {
    fake.git
      .mockReturnValueOnce(Effect.succeed(git_output(0, "feat/add-parser\n")))
      .mockReturnValueOnce(Effect.succeed(git_output(128)));
    const outcome = await run({}, input, scripting);
    expect(outcome.error?.message).toContain("Failed to check if branch");
    expect(outcome.result).toBeUndefined();
    expect(command_calls()).toEqual(["check-ref-format", "show-ref"]);
  });

  it("preserves the completed checkout when a post-hook fails", async () => {
    fake.hook.mockReturnValueOnce(
      Effect.fail(new CommandError({ message: "post failed" })),
    );
    const outcome = await run(
      { branch_post_commands: ["post"] },
      input,
      scripting,
    );
    expect(outcome.error?.message).toBe("Post-hook failed: post failed");
    expect(outcome.result).toMatchObject({
      branch: "feat/add-parser",
      created: true,
    });
    expect(fake.hook).toHaveBeenCalledExactlyOnceWith(
      repo.cwd,
      expect.objectContaining({ template: "post" }),
      "ignore",
      undefined,
    );
  });

  it("keeps the actual worktree and runs its post-hook with explicit cwd", async () => {
    const config = {
      worktree_pre_commands: ["pre"],
      worktree_post_commands: ["post"],
      overrides: { shell: "/bin/bash" },
    };
    fake.hook
      .mockReturnValueOnce(Effect.succeed(git_output()))
      .mockReturnValueOnce(Effect.succeed(git_output(23)));
    const outcome = await run(
      config,
      { ...input, checkout: "worktree" },
      scripting,
    );
    expect(outcome.result).toMatchObject({
      created: true,
      worktree_created: true,
      worktree_path: "/tmp/repo-add-parser",
    });
    expect(outcome.error?.message).toBe(
      "Post-hook failed: Command exited with status 23",
    );
    expect(fake.hook).toHaveBeenNthCalledWith(
      1,
      repo.cwd,
      expect.objectContaining({ template: "pre" }),
      "ignore",
      "/bin/bash",
    );
    expect(fake.hook).toHaveBeenNthCalledWith(
      2,
      "/tmp/repo-add-parser",
      expect.objectContaining({ template: "post" }),
      "ignore",
      "/bin/bash",
    );
    expect(fake.hook.mock.invocationCallOrder[0]).toBeLessThan(
      fake.git.mock.invocationCallOrder[1],
    );
    expect(fake.hook.mock.invocationCallOrder[1]).toBeGreaterThan(
      fake.git.mock.invocationCallOrder[3],
    );
  });

  it("retains the checkout result when a new worktree cannot be entered", async () => {
    fake.files.check_directory.mockReturnValue(
      Effect.fail(
        new FileError({
          path: "/tmp/repo-add-parser",
          message: "permission denied",
        }),
      ),
    );
    const outcome = await run(
      { worktree_post_commands: ["post"] },
      { ...input, checkout: "worktree" },
      scripting,
    );
    expect(outcome.result).toMatchObject({
      created: true,
      worktree_created: true,
    });
    expect(outcome.error?.message).toMatch(
      /Checkout succeeded.*permission denied/,
    );
    expect(fake.hook).not.toHaveBeenCalled();
  });
});
