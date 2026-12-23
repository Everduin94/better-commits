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

function default_template(body: string) {
  fake.files.list_directory.mockReturnValue(
    Effect.succeed([{ name: "pull_request_template.md", kind: "file" }]),
  );
  fake.files.read_template.mockReturnValue(Effect.succeed(body));
  fake.files.read_text.mockReturnValue(Effect.succeed('{"version":"1.2.3"}'));
}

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

it("shows an incomplete dry-run plan and blocks create without replayable argv", async () => {
  default_template(
    "## What changed?\n{{description}}\n\n## Why?\n{{why}}\n{{extra?}}\n",
  );
  const incomplete = {
    body: "## What changed?\nadd parser\n\n## Why?\n\n\n",
    missing: ["why"],
    created: false,
    ready: false,
    gh_argv: null,
  };
  expect(await run("--json", "--dry-run")).toMatchObject({
    exit_code: 0,
    stdout: {
      ok: true,
      error_code: null,
      result: { kind: "plan", ...incomplete },
    },
  });
  expect(await run("--json", "--var-why= ", "--var-extra=")).toMatchObject({
    exit_code: 1,
    stdout: {
      ok: false,
      error_code: "MISSING_VARIABLES",
      result: {
        kind: "create",
        ...incomplete,
        body: incomplete.body.replace("## Why?\n", "## Why?\n "),
      },
    },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("accepts script field flags with provenance and renders only the chosen commit's values", async () => {
  default_template("{{subject}}\n{{body}}\n{{how_tested}}\n{{base}}");
  const planned = await run(
    "--json",
    "--dry-run",
    "--title=Different PR title",
    '--var-how-tested=Ran on "localhost"',
  );
  expect(planned).toMatchObject({
    exit_code: 0,
    stdout: {
      state: {
        values: {
          subject: "feat(cli): DEMO-42 add parser",
          body: "Commit body",
          how_tested: 'Ran on "localhost"',
          base: null,
        },
      },
      result: {
        title: "Different PR title",
        body: 'feat(cli): DEMO-42 add parser\nCommit body\nRan on "localhost"\n',
        ready: true,
        missing: [],
        gh_argv: expect.any(Array),
        fields: expect.arrayContaining([
          {
            name: "how_tested",
            flag: "--var-how-tested",
            kind: "text",
            required: true,
            value: 'Ran on "localhost"',
            source: "flag",
          },
        ]),
      },
    },
  });
  expect(await run("--json", "--var-how-test=typo")).toMatchObject({
    exit_code: 1,
    stdout: {
      error_code: "INVALID_ARGUMENT",
      error: expect.stringContaining("--describe"),
    },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("keeps a fixed footer field list and never reads stdin in help, version or describe", async () => {
  default_template(
    "{{closes}} {{breaking_title}} {{breaking_body}} {{deprecates_title}} {{deprecates_body}} {{custom_footer}}",
  );
  fake.read_stdin.mockReturnValue(Effect.die("Unexpected stdin read"));
  expect(await run("--help")).toMatchObject({ exit_code: 0 });
  expect(await run("--json", "--version")).toMatchObject({ exit_code: 0 });
  const described = await run("--json", "--describe");
  expect(described).toMatchObject({
    exit_code: 0,
    stdout: {
      state: {
        input: null,
        values: {
          closes: null,
          breaking_title: null,
          breaking_body: null,
          deprecates_title: null,
          deprecates_body: null,
          custom_footer: null,
        },
      },
      result: { kind: "describe", missing: [], ready: true },
    },
  });
  expect(fake.read_stdin).not.toHaveBeenCalled();
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("uses the declared type only when the piped commit is no longer conventional", async () => {
  default_template(
    "{{type}} {{subject}} {{description}} {{body}} {{custom_footer}}",
  );
  fake.read_stdin.mockReturnValue(
    Effect.succeed(
      JSON.stringify({
        schema_version: 1,
        version: "1.2.3",
        tool: "better-commits",
        command: "commit",
        dry_run: true,
        ok: true,
        error: null,
        state: {
          type: "fix",
          simulated_unknown: "not a built-in",
          custom_footer: "Note: example",
        },
        result: {
          branch: "feat/topic",
          sha: null,
          committed: false,
          message: null,
          planned_message: "Rewrite description\n\nPlanned body",
        },
      }),
    ),
  );
  expect(await run("--json", "--dry-run")).toMatchObject({
    exit_code: 0,
    stdout: {
      state: { type: "fix", type_source: "stdin", input: "better-commits" },
      result: {
        title: "Rewrite description",
        body: "fix Rewrite description Rewrite description Planned body Note: example",
      },
    },
  });
  expect(await run("--json")).toMatchObject({
    exit_code: 1,
    stdout: {
      error_code: "INPUT_INVALID",
      error: expect.stringContaining(
        "Cannot create from a dry-run commit document",
      ),
    },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});
