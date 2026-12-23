import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, assert, beforeEach, describe, expect, it } from "vitest";
import type { Handoff } from "./utils/handoff";

const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const entries = {
  "better-branch": "branch.ts",
  "better-commits": "index.ts",
  "better-pull-request": "pull-request.ts",
};
type Tool = keyof typeof entries;
type Document = {
  ok: boolean;
  error: string | null;
  result: Record<string, unknown> | null;
  handoff?: Handoff | null;
};

const BRANCH = [
  "--user=everduin",
  "--type=feat",
  "--ticket=CXP-123",
  "--scope=avf",
  "--description=count cases",
];
const FEAT = `## Why
{{why}}

## How tested
- [ ] Unit tests
- [ ] Checked in the browser

- **Jira issue:** CXP-???
`;
const FIX = `## Root cause
{{root_cause}}

Ticket: {{ticket}}
`;

let root: string;
let repo: string;
let env: NodeJS.ProcessEnv;
let gh_log: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "better-handoff-")));
  repo = join(root, "repo");
  const home = join(root, "home");
  const bin = join(root, "bin");
  for (const path of [repo, home, bin]) mkdirSync(path);
  gh_log = join(root, "gh.jsonl");
  env = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)),
    ),
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: join(home, ".gitconfig"),
    GIT_CEILING_DIRECTORIES: root,
    NODE_OPTIONS: "",
    NO_COLOR: "1",
    PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
    TEST_GH_LOG: gh_log,
  };
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env node
const fs = require('node:fs');
const body = fs.readFileSync(0, 'utf8');
fs.appendFileSync(process.env.TEST_GH_LOG, JSON.stringify({ argv: process.argv.slice(2), body }) + '\\n');
console.log('https://example.invalid/owner/repo/pull/42');
`,
    { mode: 0o755 },
  );
  git(["init", "--quiet", "--initial-branch=main", "--template="]);
  git(["config", "user.name", "Handoff Tests"]);
  git(["config", "user.email", "handoff@example.invalid"]);
  write(".github/PULL_REQUEST_TEMPLATE/feat.md", FEAT);
  write(".github/PULL_REQUEST_TEMPLATE/fix.md", FIX);
  config({});
  git(["add", "."]);
  git(["commit", "--quiet", "-m", "Initial commit"]);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function git(args: string[], cwd = repo) {
  return execFileSync("git", args, { cwd, env, encoding: "utf8" }).trimEnd();
}

function write(path: string, text: string, cwd = repo) {
  mkdirSync(dirname(join(cwd, path)), { recursive: true });
  writeFileSync(join(cwd, path), text);
}

function config(settings: Record<string, unknown>, cwd = repo) {
  const scopes = { initial_value: "avf", options: [{ value: "avf" }] };
  write(
    ".better-commits.json",
    JSON.stringify({ commit_scope: scopes, ...settings }),
    cwd,
  );
}

function run(tool: Tool, args: string[], cwd = repo, input?: string) {
  const cli = fileURLToPath(new URL(entries[tool], import.meta.url));
  const outcome = spawnSync(
    process.execPath,
    ["--import", tsx, cli, "--json", ...args],
    { cwd, env, encoding: "utf8", input, timeout: 10_000 },
  );
  if (outcome.error) throw outcome.error;
  expect(outcome.status, outcome.stderr).toBe(0);
  const document = JSON.parse(outcome.stdout) as Document;
  expect(document).toMatchObject({ ok: true, error: null });
  return { document, stdout: outcome.stdout };
}

/**
 * What an agent passes after reading only the handoff: every required flag and
 * the optional ones it chose, never one it already inferred.
 */
function fill(
  handoff: Handoff | null | undefined,
  command: Tool,
  answers: Record<string, string | string[]>,
): string[] {
  assert(handoff);
  expect(handoff).toMatchObject({ command, error: null });
  const offered = [...handoff.required, ...handoff.optional];
  for (const { flag } of handoff.required) expect(answers).toHaveProperty(flag);
  return Object.entries(answers).flatMap(([flag, answer]) => {
    const field = offered.find((entry) => entry.flag === flag);
    assert(field, `${flag} isn't in the handoff`);
    const values = [answer].flat();
    if (values.length > 1) expect(field.repeatable).toBe(true);
    for (const value of values) {
      if (field.choices) expect(field.choices).toContain(value);
      if (field.max_length)
        expect(value.length).toBeLessThanOrEqual(field.max_length);
    }
    return values.map((value) => `${flag}=${value}`);
  });
}

function stage(cwd = repo) {
  writeFileSync(join(cwd, "cards.ts"), "export const count = 3;\n");
  git(["add", "cards.ts"], cwd);
}

function gh_calls(): { argv: string[]; body: string }[] {
  if (!existsSync(gh_log)) return [];
  return readFileSync(gh_log, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { argv: string[]; body: string });
}

describe.skipIf(process.platform === "win32")("command handoffs", () => {
  it("takes a fresh agent from branch to PR without reading config or templates", () => {
    const branched = run("better-branch", BRANCH).document;
    const title = "count each suite's test cases";
    const commit_flags = fill(branched.handoff, "better-commits", {
      "--title": title,
    });
    expect(commit_flags).toEqual([`--title=${title}`]);
    stage();
    const committed = run("better-commits", commit_flags);
    const saved = committed.stdout;
    expect(committed.document.result).toMatchObject({
      message: `feat(avf): CXP-123 ${title}`,
      sha: git(["rev-parse", "HEAD"]),
    });
    expect(committed.document.handoff).toEqual({
      command: "better-pull-request",
      stdin: "better-commits",
      error: null,
      inferred: [
        { flag: "--title", value: `feat(avf): CXP-123 ${title}` },
        { flag: "--type", value: "feat" },
      ],
      required: [{ flag: "--var-why" }],
      optional: [
        {
          flag: "--check-how-tested",
          choices: ["Unit tests", "Checked in the browser"],
          repeatable: true,
        },
      ],
    });

    const pr_flags = fill(committed.document.handoff, "better-pull-request", {
      "--var-why": "Each card hid its count.",
      "--check-how-tested": ["Unit tests", "Checked in the browser"],
    });
    const plan = run(
      "better-pull-request",
      ["--dry-run", ...pr_flags],
      repo,
      saved,
    ).document;
    expect(plan.result).toMatchObject({
      ready: true,
      missing: [],
      title: `feat(avf): CXP-123 ${title}`,
      body: `## Why
Each card hid its count.

## How tested
- [x] Unit tests
- [x] Checked in the browser

- **Jira issue:** CXP-123
`,
    });
    expect(gh_calls()).toEqual([]);

    const created = run("better-pull-request", pr_flags, repo, saved).document;
    expect(created.result).toMatchObject({ created: true, number: 42 });
    expect(gh_calls()).toEqual([
      {
        argv: expect.arrayContaining([
          "--title",
          `feat(avf): CXP-123 ${title}`,
          "--head",
          "everduin/feat/CXP-123-avf-count-cases",
        ]),
        body: plan.result?.body,
      },
    ]);
  });

  it("routes the PR handoff by the subject a commit-msg hook saved", () => {
    run("better-branch", BRANCH);
    write(
      ".git/hooks/commit-msg",
      `#!/bin/sh\nsed 's/^feat(avf):/fix(avf):/' "$1" > "$1.tmp" && mv "$1.tmp" "$1"\n`,
    );
    execFileSync("chmod", ["+x", join(repo, ".git/hooks/commit-msg")]);
    stage();
    const committed = run("better-commits", ["--title=keep counts"]);
    expect(committed.document.result).toMatchObject({
      planned_message: "feat(avf): CXP-123 keep counts",
      message: "fix(avf): CXP-123 keep counts",
    });
    const handoff = committed.document.handoff;
    expect(handoff).toMatchObject({
      inferred: [
        { flag: "--title", value: "fix(avf): CXP-123 keep counts" },
        { flag: "--type", value: "fix" },
        { flag: "--var-ticket", value: "CXP-123" },
      ],
      required: [{ flag: "--var-root-cause" }],
      optional: [],
    });
    const flags = fill(handoff, "better-pull-request", {
      "--var-root-cause": "The total was never summed.",
    });
    const plan = run(
      "better-pull-request",
      ["--dry-run", ...flags],
      repo,
      committed.stdout,
    ).document;
    expect(plan.result).toMatchObject({
      ready: true,
      body: "## Root cause\nThe total was never summed.\n\nTicket: CXP-123\n",
    });
  });

  it("follows the repo's ticket layout and required body", () => {
    config({
      commit_scope: {
        custom_scope: true,
        initial_value: "avf",
        options: [{ value: "avf" }],
      },
      commit_body: { required: true },
      commit_footer: { enable: false },
      check_ticket: { title_position: "before-colon", surround: "[]" },
    });
    git(["commit", "--quiet", "-am", "Change the commit rules"]);
    const branched = run("better-branch", BRANCH).document;
    // Any scope passes with custom_scope, so the handoff lists no choices.
    expect(branched.handoff).toEqual({
      command: "better-commits",
      error: null,
      inferred: [
        { flag: "--type", value: "feat", choices: expect.any(Array) },
        { flag: "--scope", value: "avf" },
        { flag: "--ticket", value: "CXP-123" },
      ],
      required: [{ flag: "--title", max_length: 54 }, { flag: "--body" }],
      optional: [],
    });
    stage();
    const committed = run(
      "better-commits",
      fill(branched.handoff, "better-commits", {
        "--title": "sum the cards",
        "--body": "Count every suite.",
      }),
    );
    expect(committed.document.result).toMatchObject({
      message: "feat(avf) [CXP-123]: sum the cards\n\nCount every suite.",
    });
    const plan = run(
      "better-pull-request",
      [
        "--dry-run",
        ...fill(committed.document.handoff, "better-pull-request", {
          "--var-why": "Totals were missing.",
        }),
      ],
      repo,
      committed.stdout,
    ).document;
    expect(plan.result).toMatchObject({
      ready: true,
      body: expect.stringContaining("**Jira issue:** CXP-123"),
    });
  });

  it("plans from the new worktree's committed files, not the caller's edits", () => {
    // Uncommitted edits in the main checkout don't exist in a new worktree.
    write(".github/PULL_REQUEST_TEMPLATE/feat.md", `${FEAT}\n{{risk}}\n`);
    config({ commit_body: { required: true } });
    const branched = run("better-branch", [
      ...BRANCH,
      "--checkout=worktree",
    ]).document;
    const tree = branched.result?.worktree_path;
    assert(typeof tree === "string");
    expect(branched.handoff?.required).toEqual([
      { flag: "--title", max_length: 54 },
    ]);
    const flags = fill(branched.handoff, "better-commits", {
      "--title": "in a worktree",
    });
    stage(tree);
    const committed = run("better-commits", flags, tree);
    expect(committed.document.handoff).toMatchObject({
      required: [{ flag: "--var-why" }],
    });
    const plan = run(
      "better-pull-request",
      [
        "--dry-run",
        ...fill(committed.document.handoff, "better-pull-request", {
          "--var-why": "Worktree change.",
        }),
      ],
      tree,
      committed.stdout,
    ).document;
    expect(plan.result).toMatchObject({ ready: true, missing: [] });
    const main = run("better-pull-request", ["--describe", "--type=feat"]);
    expect(main.document.result?.fields).toContainEqual(
      expect.objectContaining({ flag: "--var-risk", required: true }),
    );
  });

  it("keeps a commit and exit 0 when PR discovery fails", () => {
    config({ pull_request: { templates: { feat: ".github/gone.md" } } });
    git(["commit", "--quiet", "-am", "Map feat to a missing template"]);
    run("better-branch", BRANCH);
    stage();
    const committed = run("better-commits", ["--title=still committed"]);
    expect(committed.document.result).toMatchObject({
      committed: true,
      sha: git(["rev-parse", "HEAD"]),
    });
    expect(committed.document.handoff).toEqual({
      command: "better-pull-request",
      error: expect.stringContaining("Template not found: .github/gone.md"),
      inferred: [],
      required: [],
      optional: [],
    });
  });

  it("gives the PR handoff the same field descriptions as --describe", () => {
    write(
      ".github/PULL_REQUEST_TEMPLATE/feat.md",
      "## Why\n<!-- What breaks without this change? -->\n{{why}}\n\n## Notes\n{{notes?}}\n",
    );
    git(["commit", "--quiet", "-am", "Describe the why field"]);
    git(["checkout", "--quiet", "-b", "feat/hints"]);
    stage();
    const committed = run("better-commits", [
      "--type=feat",
      "--title=add hints",
    ]);
    const handoff = committed.document.handoff;
    const fields = run("better-pull-request", ["--describe"]).document.result
      ?.fields;
    assert(handoff && Array.isArray(fields));
    const why = "What breaks without this change?";
    expect(handoff.required).toEqual([{ flag: "--var-why", description: why }]);
    expect(handoff.optional).toEqual([{ flag: "--var-notes" }]);
    expect(fields).toEqual([
      expect.objectContaining({ flag: "--var-why", description: why }),
      expect.objectContaining({ flag: "--var-notes" }),
    ]);
    expect(fields[1]).not.toHaveProperty("description");
  });
});
