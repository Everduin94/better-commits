import { Effect } from "effect";
import { beforeEach, expect, it } from "vitest";
import { pull_request_program } from "../cli/pull-request-command";
import { Cancelled, PromptError } from "../services/terminal";
import { fake_services, git_output, repo } from "../test/fake-services";
import { optional_message, space_to_select_message } from "../utils/messages";
import { parse_pr_options } from "../utils/pr/options";

const invocation = {
  cwd: Effect.succeed(repo.cwd),
  home: "/home/test",
  package_json: "/tool/package.json",
};
const sha = "a".repeat(40);
const fake_url = "https://example.invalid/owner/repo/pull/42";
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

function template_choices(
  name: string,
  content = "Custom {{verify}}\nNotes: {{extra?}}\nBuilt-in: {{ticket}}",
) {
  fake.files.list_directory.mockImplementation((path) =>
    Effect.succeed(
      path === repo.cwd
        ? [
            { name: "pull_request_template.md", kind: "file" },
            { name: "PULL_REQUEST_TEMPLATE", kind: "directory" },
          ]
        : [{ name, kind: "file" }],
    ),
  );
  fake.files.read_template.mockImplementation((_root, path) =>
    Effect.succeed(path.endsWith(`/${name}`) ? content : "Default {{kept?}}"),
  );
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

it("offers the default first, prompts in order, and previews answers before create", async () => {
  template_choices("docs.md");
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.select.mockReturnValue(
    Effect.succeed("PULL_REQUEST_TEMPLATE/docs.md"),
  );
  fake.terminal.text
    .mockReturnValueOnce(Effect.succeed("Edited PR title"))
    .mockReturnValueOnce(Effect.succeed("Ran tests"))
    .mockReturnValueOnce(Effect.succeed(""));
  fake.create_pr.mockReturnValue(Effect.succeed(git_output(0, fake_url)));
  expect(await run()).toEqual({ exit_code: 0 });
  expect(fake.terminal.select).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      initialValue: "pull_request_template.md",
      options: expect.arrayContaining([
        {
          value: "PULL_REQUEST_TEMPLATE/docs.md",
          label: "PULL_REQUEST_TEMPLATE/docs.md",
        },
      ]),
    }),
    undefined,
  );
  const calls = fake.terminal.text.mock.calls;
  expect(calls.map(([props]) => props.message)).toEqual([
    "PR title",
    "Verify",
    optional_message("Extra"),
  ]);
  expect(calls[0][0].initialValue).toBe("feat(cli): DEMO-42 add parser");
  expect(calls[1][0].validate?.(" ")).toBe("A value is required");
  expect(calls[2][0].validate?.("")).toBeUndefined();
  const order = [
    fake.terminal.banner,
    fake.terminal.log,
    fake.terminal.select,
    fake.terminal.text,
    fake.terminal.note,
    fake.terminal.confirm,
    fake.create_pr,
  ].map((mock) => mock.mock.invocationCallOrder[0]);
  expect(order).toEqual(order.toSorted((a, b) => a - b));
  expect(fake.create_pr).toHaveBeenCalledExactlyOnceWith(
    repo.cwd,
    [
      "pr",
      "create",
      "--title",
      "Edited PR title",
      "--body-file",
      "-",
      "--head",
      "feat/topic",
    ],
    "Custom Ran tests\nNotes: \nBuilt-in: DEMO-42",
  );
});

it.each([
  ["feat.md", []],
  ["feature.md", []],
  ["docs.md", ["--var-kept=Good"]],
  ["docs.md", ["--template=PULL_REQUEST_TEMPLATE/docs.md"]],
])(
  "does not reopen template or field choices answered by inference/flags (%s)",
  async (name, args) => {
    template_choices(name, "Typed template");
    fake.terminal.can_prompt.mockReturnValue(true);
    expect(await run("--dry-run", "--title=Given", ...args)).toEqual({
      exit_code: 0,
    });
    expect(fake.terminal.select).not.toHaveBeenCalled();
    expect(fake.terminal.text).not.toHaveBeenCalled();
    expect(fake.create_pr).not.toHaveBeenCalled();
  },
);

it("preserves prompted and flagged answers when gh returns no usable URL", async () => {
  default_template("## What changed?\n{{what_changed}}\nNotes: {{notes?}}\n");
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.text.mockReturnValue(Effect.succeed("It's $HOME"));
  fake.create_pr.mockReturnValue(Effect.succeed(git_output(0)));
  expect(await run("--title=Given", "--var-notes=")).toEqual({ exit_code: 1 });
  expect(fake.terminal.diagnostic).toHaveBeenCalledWith(
    expect.stringContaining(
      String.raw`--var-what-changed='It'\''s $HOME' --var-notes=''`,
    ),
  );
  expect(fake.terminal.log).toHaveBeenCalledWith(
    "error",
    expect.stringContaining("without a PR URL"),
  );
  expect(fake.create_pr).toHaveBeenCalledOnce();
});

it("prompts for structural fields in order with existing checklist values selected", async () => {
  default_template(
    "## Context\n\n<!-- Guidance -->\n\n## Verified\n- [x] Browser\n- [ ] Unit tests\n\n{{extra?}}\n",
  );
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.text
    .mockReturnValueOnce(Effect.succeed("Context goes here"))
    .mockReturnValueOnce(Effect.succeed(""));
  fake.terminal.multiselect.mockReturnValue(
    Effect.succeed(["Browser", "Unit tests"]),
  );
  fake.create_pr.mockReturnValue(Effect.succeed(git_output(0, fake_url)));
  expect(await run("--title=Given")).toEqual({ exit_code: 0 });
  expect(fake.terminal.text.mock.calls.map(([props]) => props.message)).toEqual(
    [optional_message("Context"), optional_message("Extra")],
  );
  expect(fake.terminal.text.mock.calls[0][0].initialValue).toBe("Commit body");
  expect(fake.terminal.multiselect).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      message: space_to_select_message(optional_message("Verified")),
      initialValues: ["Browser"],
      required: false,
    }),
    undefined,
  );
  const [first, second] = fake.terminal.text.mock.invocationCallOrder;
  expect(fake.terminal.multiselect.mock.invocationCallOrder[0]).toBeGreaterThan(
    first,
  );
  expect(fake.terminal.multiselect.mock.invocationCallOrder[0]).toBeLessThan(
    second,
  );
  expect(fake.create_pr).toHaveBeenCalledWith(
    repo.cwd,
    expect.any(Array),
    "## Context\n\n<!-- Guidance -->\n\nContext goes here\n\n## Verified\n- [x] Browser\n- [x] Unit tests\n\n\n",
  );
});

it("uses the ad hoc or piped commit body as the first section and describes the default", async () => {
  default_template(
    "## Context\n\n<!-- Guidance -->\n\n## Why\n\n<!-- More guidance -->\n",
  );
  const described = await run("--json", "--describe");
  expect(described).toMatchObject({
    stdout: {
      result: {
        fields: [
          { flag: "--section-context", value: "Commit body", source: "body" },
          { flag: "--section-why", value: null },
        ],
      },
    },
  });
  expect(await run("--json", "--dry-run")).toMatchObject({
    stdout: {
      result: {
        body: expect.stringContaining(
          "<!-- Guidance -->\n\nCommit body\n\n## Why",
        ),
      },
    },
  });
  fake.read_stdin.mockReturnValue(
    Effect.succeed(
      JSON.stringify({
        schema_version: 1,
        version: "1",
        tool: "better-commits",
        command: "commit",
        ok: true,
        dry_run: false,
        error: null,
        state: {},
        result: {
          branch: "feat/topic",
          committed: true,
          sha,
          message: "fix: actual\n\nPiped body",
          planned_message: "fix: actual\n\nPiped body",
        },
      }),
    ),
  );
  expect(await run("--json", "--dry-run")).toMatchObject({
    stdout: {
      state: { input: "better-commits" },
      result: {
        body: expect.stringContaining(
          "<!-- Guidance -->\n\nPiped body\n\n## Why",
        ),
      },
    },
  });
  expect(await run("--json", "--dry-run", "--section-context=")).toMatchObject({
    stdout: {
      result: {
        body: "## Context\n\n<!-- Guidance -->\n\n## Why\n\n<!-- More guidance -->\n",
      },
    },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it("skips duplicate labels without losing earlier answers and prints the structural rerun flags", async () => {
  default_template(
    "## Context\n\n<!-- Guidance -->\n\n## Risk\n- [x] Same\n- [ ] SAME\n\n## Verified\n- [ ] Browser\n- [ ] Unit tests\n",
  );
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.text.mockReturnValue(Effect.succeed("It's $HOME"));
  fake.terminal.multiselect.mockReturnValue(
    Effect.succeed(["Browser", "Unit tests"]),
  );
  fake.create_pr.mockReturnValue(
    Effect.succeed(git_output(1, "", "head missing")),
  );
  expect(await run("--title=Given")).toEqual({ exit_code: 1 });
  expect(fake.terminal.multiselect).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      message: space_to_select_message(optional_message("Verified")),
    }),
    undefined,
  );
  expect(fake.terminal.log).toHaveBeenCalledWith(
    "warn",
    expect.stringContaining("duplicate checklist labels"),
  );
  expect(fake.create_pr).toHaveBeenCalledExactlyOnceWith(
    repo.cwd,
    expect.any(Array),
    expect.stringContaining(
      "It's $HOME\n\n## Risk\n- [x] Same\n- [ ] SAME\n\n## Verified\n- [x] Browser\n- [x] Unit tests",
    ),
  );
  expect(fake.terminal.diagnostic).toHaveBeenCalledWith(
    expect.stringContaining(
      String.raw`--section-context='It'\''s $HOME' --check-verified='Browser' --check-verified='Unit tests'`,
    ),
  );
});

it("shows colliding structural fields in describe and blocks their ambiguous flags before create", async () => {
  default_template(
    "## Verified\n- [ ] Browser\n\n## Verified!\n- [ ] Unit tests\n",
  );
  expect(await run("--describe", "--json")).toMatchObject({
    exit_code: 0,
    stdout: {
      result: {
        fields: [
          { flag: "--check-verified", choices: ["Browser"] },
          { flag: "--check-verified", choices: ["Unit tests"] },
        ],
      },
    },
  });
  expect(await run("--json", "--check-verified=Browser")).toMatchObject({
    exit_code: 1,
    stdout: {
      error_code: "INVALID_ARGUMENT",
      error: expect.stringContaining("Ambiguous flag --check-verified"),
    },
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});

it.each(["template", "title", "field"])(
  "cannot reach create after cancelling the %s prompt",
  async (where) => {
    template_choices("docs.md");
    fake.terminal.can_prompt.mockReturnValue(true);
    const cancelled = Effect.fail(new Cancelled());
    if (where === "template") fake.terminal.select.mockReturnValue(cancelled);
    if (where === "title") fake.terminal.text.mockReturnValue(cancelled);
    if (where === "field")
      fake.terminal.text
        .mockReturnValueOnce(Effect.succeed("PR title"))
        .mockReturnValue(cancelled);
    expect(await run()).toEqual({ exit_code: 0 });
    expect(fake.terminal.note).not.toHaveBeenCalled();
    expect(fake.terminal.confirm).not.toHaveBeenCalled();
    expect(fake.create_pr).not.toHaveBeenCalled();
  },
);

it("shows a template comment as the field's hint without filling or relabeling it", async () => {
  default_template(
    "## Went well\n<!-- explain what went right -->\n{{went_well}}\n\n## Notes\n{{notes?}}\n\n## Context\n\n<!-- Guidance -->\n",
  );
  expect(await run("--json", "--describe")).toMatchObject({
    stdout: {
      result: {
        fields: [
          { flag: "--var-went-well", description: "explain what went right" },
          expect.not.objectContaining({ description: expect.anything() }),
          expect.not.objectContaining({ description: expect.anything() }),
        ],
      },
    },
  });
  fake.terminal.can_prompt.mockReturnValue(true);
  fake.terminal.text
    .mockReturnValueOnce(Effect.succeed("Ran tests"))
    .mockReturnValueOnce(Effect.succeed(""));
  fake.create_pr.mockReturnValue(Effect.succeed(git_output(0, fake_url)));
  expect(await run("--title=Given")).toEqual({ exit_code: 0 });
  const calls = fake.terminal.text.mock.calls.map(([props]) => props);
  expect(calls.map(({ message, hint }) => [message, hint])).toEqual([
    ["Went well", "explain what went right"],
    [optional_message("Notes"), undefined],
    [optional_message("Context"), undefined],
  ]);
  expect(calls[0].initialValue).toBeUndefined();
  expect(calls[0].validate?.("")).toBe("A value is required");
  expect(fake.create_pr).toHaveBeenCalledExactlyOnceWith(
    repo.cwd,
    expect.any(Array),
    "## Went well\n<!-- explain what went right -->\nRan tests\n\n## Notes\n\n\n## Context\n\n<!-- Guidance -->\n\nCommit body\n",
  );
});
