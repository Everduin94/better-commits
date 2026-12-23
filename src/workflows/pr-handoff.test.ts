import { Effect } from "effect";
import { parse } from "valibot";
import { assert, beforeEach, expect, it } from "vitest";
import { pull_request_program } from "../cli/pull-request-command";
import { fake_services, git_output, repo } from "../test/fake-services";
import { build_commit_payload, type CommitResult } from "../utils/json-payload";
import type { PullRequestPayload } from "../utils/pr/output";
import { parse_pr_options } from "../utils/pr/options";
import { CommitState } from "../valibot-state";
import { discover_pr_handoff } from "./pr-handoff";

const home = "/home/test";
const invocation = {
  cwd: Effect.succeed(repo.cwd),
  home,
  package_json: "/tool/package.json",
};
const sha = "a".repeat(40);
const message = "feat(cli): DEMO-7 add parser\n\nParse the flags.";
const template = [
  "## Why",
  "{{why}}",
  "## Details",
  "<!-- What changed? -->",
  "## Tested",
  "- [ ] Unit tests",
  "- [x] Manual",
  "{{ticket}} {{notes?}} {{type}}",
].join("\n");
let fake: ReturnType<typeof fake_services>;
let branch: string;

beforeEach(() => {
  fake = fake_services();
  branch = "feat/topic";
  fake.git.mockImplementation((_context, args) => {
    if (args[0] === "rev-parse" && args[1] === "--show-toplevel")
      return Effect.succeed(git_output(0, `${repo.cwd}\n`));
    if (args[0] === "branch")
      return Effect.succeed(git_output(0, `${branch}\n`));
    if (args.includes("refs/heads/feat/topic^{commit}"))
      return Effect.succeed(git_output(0, `${sha}\n`));
    return Effect.succeed(git_output(1));
  });
  fake.files.list_directory.mockImplementation((path) =>
    Effect.succeed(
      path === repo.cwd
        ? [{ name: "PULL_REQUEST_TEMPLATE", kind: "directory" }]
        : [{ name: "feat.md", kind: "file" }],
    ),
  );
  fake.files.read_template.mockReturnValue(Effect.succeed(template));
  fake.files.read_text.mockReturnValue(Effect.succeed('{"version":"1.2.3"}'));
});

function commit(result: Partial<CommitResult> = {}) {
  return build_commit_payload({
    version: "1.2.3",
    dry_run: false,
    state: parse(CommitState, { type: "feat", title: "add parser" }),
    result: {
      committed: true,
      sha,
      branch: "feat/topic",
      message,
      planned_message: message,
      ...result,
    },
  });
}

function discover(payload = commit()) {
  return fake.run(discover_pr_handoff(payload, repo, home));
}

async function plan(input: string, ...args: string[]) {
  fake.read_stdin.mockReturnValue(Effect.succeed(input));
  const options = parse_pr_options(["--json", "--dry-run", ...args]);
  const reply = await fake.run(pull_request_program(invocation, options));
  return reply.stdout as PullRequestPayload;
}

it("matches the plan better-pull-request makes from the same document", async () => {
  const payload = commit();
  const handoff = await discover(payload);
  expect(handoff).toEqual({
    command: "better-pull-request",
    stdin: "better-commits",
    error: null,
    inferred: [
      { flag: "--title", value: "feat(cli): DEMO-7 add parser" },
      { flag: "--type", value: "feat" },
      { flag: "--section-details", value: "Parse the flags." },
      {
        flag: "--check-tested",
        value: ["Manual"],
        choices: ["Unit tests", "Manual"],
        repeatable: true,
      },
      { flag: "--var-ticket", value: "DEMO-7" },
    ],
    required: [{ flag: "--var-why" }],
    optional: [{ flag: "--var-notes" }],
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
  expect(fake.files.write_text).not.toHaveBeenCalled();
  expect(fake.git.mock.calls.every(([context]) => context.local_only)).toBe(
    true,
  );

  const input = JSON.stringify(payload);
  const planned = await plan(input);
  const { result, state } = planned;
  assert(result);
  expect(result.title).toBe(handoff.inferred[0].value);
  expect(state?.type).toBe(handoff.inferred[1].value);
  expect(
    result.fields
      .filter(({ name }) => result.missing.includes(name))
      .map(({ flag }) => flag),
  ).toEqual(handoff.required.map(({ flag }) => flag));
  for (const { flag, value } of handoff.inferred.slice(2))
    expect(result.fields.find((field) => field.flag === flag)?.value).toEqual(
      value,
    );
  const filled = await plan(input, "--var-why", "Flags were ignored.");
  expect(filled.result).toMatchObject({ ready: true, missing: [] });
});

it.each([
  ["a detached HEAD", () => (branch = ""), commit(), /Detached HEAD/],
  [
    "a commit that isn't the branch head",
    () => undefined,
    commit({ sha: "b".repeat(40) }),
    /not the selected local head/,
  ],
  [
    "an unreadable template",
    () =>
      fake.files.read_template.mockReturnValue(Effect.succeed("{{x}} {{x?}}")),
    commit(),
    /PULL_REQUEST_TEMPLATE\/feat\.md: Conflicting/,
  ],
  [
    "a defect",
    () => fake.files.list_directory.mockReturnValue(Effect.die("list failed")),
    commit(),
    /list failed/,
  ],
])("keeps %s inside the handoff", async (_name, arrange, payload, error) => {
  arrange();
  expect(await discover(payload)).toEqual({
    command: "better-pull-request",
    error: expect.stringMatching(error),
    inferred: [],
    required: [],
    optional: [],
  });
  expect(fake.create_pr).not.toHaveBeenCalled();
});
