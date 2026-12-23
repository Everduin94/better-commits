import { execFileSync, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { PullRequestPayload } from "./utils/pr/output";

const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const cli = fileURLToPath(new URL("./pull-request.ts", import.meta.url));
let root: string;
let cwd: string;
let home: string;
let env: NodeJS.ProcessEnv;
let gh_log: string;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "better-pr-")));
  cwd = join(root, "repo with spaces");
  home = join(root, "home");
  mkdirSync(cwd);
  mkdirSync(home);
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
  };
  const bin = join(root, "bin");
  mkdirSync(bin);
  gh_log = join(root, "gh.jsonl");
  env.PATH = `${bin}${delimiter}${process.env.PATH ?? ""}`;
  env.TEST_GH_LOG = gh_log;
  env.TEST_GH_MODE = "ok";
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env node
const fs = require('node:fs');
const body = fs.readFileSync(0, 'utf8');
fs.appendFileSync(process.env.TEST_GH_LOG, JSON.stringify({
  argv: process.argv.slice(2), cwd: process.cwd(), body, prompts_disabled: process.env.GH_PROMPT_DISABLED,
}) + '\\n');
const mode = process.env.TEST_GH_MODE;
if (mode === 'ok' || mode === 'partial') console.log('https://example.invalid/owner/repo/pull/42');
if (mode === 'partial') console.log('extra output after the URL');
if (mode === 'fail' || mode === 'partial') {
  console.error('head missing');
  process.exitCode = 23;
}
`,
    { mode: 0o755 },
  );
  git("init", "--quiet", "--initial-branch=main", "--template=");
  git("config", "user.name", "PR CLI Tests");
  git("config", "user.email", "pr-cli@example.invalid");
  commit("Initial commit");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function git(...args: string[]) {
  return execFileSync("git", args, {
    cwd,
    env,
    encoding: "utf8",
    stdio: "pipe",
  }).trimEnd();
}

function commit(subject: string, ...args: string[]) {
  return git("commit", "--quiet", "--allow-empty", "-m", subject, ...args);
}

function run(
  args: string[],
  directory = cwd,
  input?: string | Buffer | number,
) {
  const outcome = spawnSync(process.execPath, ["--import", tsx, cli, ...args], {
    cwd: directory,
    env,
    encoding: "utf8",
    stdio: [
      typeof input === "number"
        ? input
        : input === undefined
          ? "ignore"
          : "pipe",
      "pipe",
      "pipe",
    ],
    input: typeof input === "number" ? undefined : input,
    timeout: 10_000,
  });
  if (outcome.error) throw outcome.error;
  return outcome;
}

function document(outcome: ReturnType<typeof run>, ok = true) {
  expect(outcome.status, outcome.stderr).toBe(ok ? 0 : 1);
  const payload = JSON.parse(outcome.stdout) as PullRequestPayload;
  expect(payload).toMatchObject({
    tool: "better-pull-request",
    command: "pull-request",
    schema_version: 1,
    ok,
  });
  return payload;
}

function templates() {
  mkdirSync(join(cwd, ".github/PULL_REQUEST_TEMPLATE"), { recursive: true });
  for (const type of ["feat", "fix", "docs"]) {
    writeFileSync(
      join(cwd, `.github/PULL_REQUEST_TEMPLATE/${type}.md`),
      `${type} template\n`,
    );
  }
  writeFileSync(
    join(cwd, ".github/pull_request_template.md"),
    "Default template\n",
  );
}

it("plans from a subdirectory using local edits, and explains a default", () => {
  templates();
  git("checkout", "-qb", "chore/tooling");
  commit("chore(cli): TASK-42 update scripts");
  const directory = join(cwd, "nested checkout path");
  mkdirSync(directory);
  const outcome = run(["--json", "--dry-run"], directory);
  expect(document(outcome)).toMatchObject({
    dry_run: true,
    state: {
      type: "chore",
      type_source: "branch_commits",
      scope: "cli",
      ticket: "TASK-42",
      compare: { ref: "refs/heads/main", commit_count: 1 },
    },
    result: {
      title: "chore(cli): TASK-42 update scripts",
      template: ".github/pull_request_template.md",
      template_source: "default",
      body: "Default template\n",
      created: false,
    },
  });
  expect(outcome.stderr).toContain('no "chore" template, using the default');
  expect(outcome.stderr).toContain("Type chore (from commits)");
  expect(outcome.stderr).toContain("1 commit since main");
  expect(outcome.stderr).not.toContain("refs/heads/main");
  expect(existsSync(join(home, ".better-commits.jsonc"))).toBe(false);
  expect(existsSync(join(home, ".config"))).toBe(false);
});

it("uses a two-dot range: base-only commits do not route the PR", () => {
  templates();
  git("branch", "feat/topic");
  commit("fix: base only");
  git("checkout", "-q", "feat/topic");
  commit("feat: branch only");
  commit("docs: document it");
  const payload = document(run(["--json", "--dry-run"]));
  expect(payload).toMatchObject({
    state: {
      type: "feat",
      type_source: "branch_commits",
      compare: { commit_count: 2 },
    },
    result: {
      title: "feat: branch only",
      template: ".github/PULL_REQUEST_TEMPLATE/feat.md",
    },
  });
});

it("warns about a stacked branch, then follows gh-merge-base and --base", () => {
  templates();
  git("checkout", "-qb", "feat/parent");
  commit("feat: parent");
  git("checkout", "-qb", "fix/child");
  commit("fix: child");
  const flags = ["--dry-run", "--json"];
  const stacked = document(run(flags));
  expect(stacked.result).toMatchObject({
    title: "feat: parent",
    warnings: [expect.stringContaining('suggests "fix"')],
  });
  git("config", "branch.fix/child.gh-merge-base", "feat/parent");
  git("update-ref", "refs/remotes/origin/feat/parent", "feat/parent");
  expect(document(run(flags))).toMatchObject({
    state: {
      type: "fix",
      base: "feat/parent",
      compare: { ref: "refs/remotes/origin/feat/parent", commit_count: 1 },
    },
    result: {
      title: "fix: child",
      template: ".github/PULL_REQUEST_TEMPLATE/fix.md",
      warnings: [],
    },
  });
  expect(
    document(
      run([...flags, "--base=main", "--title=change the title", "--type=docs"]),
    ),
  ).toMatchObject({
    state: {
      type: "docs",
      type_source: "flag",
      base: "main",
      compare: { commit_count: 2 },
    },
    result: {
      title: "change the title",
      template: ".github/PULL_REQUEST_TEMPLATE/docs.md",
    },
  });
});

it("does not walk merges or their side commits and keeps the representative body", () => {
  git("checkout", "-qb", "docs/side");
  commit("docs: side");
  git("checkout", "-qb", "feat/topic", "main");
  commit("feat: topic", "-m", "Representative body\n\nFooter: kept");
  git("merge", "--no-ff", "--quiet", "-m", "fix: merge side", "docs/side");
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: { compare: { commit_count: 1 } },
    result: {
      template_source: "none",
      title: "feat: topic",
      body: "Representative body\n\nFooter: kept",
    },
  });
});

it("uses the oldest conventional commit at 100 and falls back to head at 101", () => {
  git("checkout", "-qb", "topic");
  const parent = git("rev-parse", "HEAD");
  const input = Array.from({ length: 100 }, (_, i) => {
    const subject = i ? `fix: later ${i}` : "docs: first";
    const from = i === 0 ? `from ${parent}\n` : "";
    return `commit refs/heads/topic\ncommitter PR CLI Tests <pr-cli@example.invalid> ${1700000000 + i} +0000\ndata ${subject.length}\n${subject}\n${from}\n`;
  }).join("");
  execFileSync("git", ["fast-import", "--quiet"], {
    cwd,
    env,
    input,
    stdio: "pipe",
  });
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: { compare: { commit_count: 100 }, type: "docs" },
  });
  commit("fix: overflow");
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: {
      compare: { commit_count: null },
      type: "fix",
      type_source: "head_commit",
    },
    result: {
      title: "fix: overflow",
      warnings: [expect.stringContaining("More than 100 commits")],
    },
  });
}, 10_000);

it("does not infer a complete commit range in a depth-1 clone with a separate cached base", () => {
  git("checkout", "-qb", "topic");
  commit("feat: first");
  commit("fix: later");
  const shallow = join(root, "shallow");
  git(
    "clone",
    "--quiet",
    "--depth=1",
    "--branch",
    "topic",
    pathToFileURL(cwd).href,
    shallow,
  );
  git(
    "-C",
    shallow,
    "fetch",
    "--quiet",
    "--depth=1",
    "origin",
    "main:refs/remotes/origin/main",
  );
  expect(
    document(run(["--json", "--dry-run", "--base=main"], shallow)),
  ).toMatchObject({
    state: {
      type: "fix",
      type_source: "head_commit",
      compare: { ref: "refs/remotes/origin/main", commit_count: null },
    },
    result: {
      title: "fix: later",
      warnings: [expect.stringContaining("Shallow history")],
    },
  });
}, 10_000);

it("falls back to head and configured branch types when no compare ref exists", () => {
  git("branch", "-m", "dev/documentation/task");
  commit("First line\nSecond subject line", "-m", "Body");
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: {
      compare: null,
      base: null,
      type: "documentation",
      type_source: "branch_name",
    },
    result: {
      title: "First line",
      warnings: [expect.stringContaining("No local compare ref")],
    },
  });
  writeFileSync(
    join(cwd, ".better-commits.json"),
    JSON.stringify({ commit_type: { infer_type_from_branch: false } }),
  );
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: { type: null, type_source: null },
  });
});

it.skipIf(process.platform === "win32")(
  "discovers case-insensitive names but ignores symlinks and nested templates",
  () => {
    mkdirSync(join(cwd, ".github/pull_request_TEMPLATE/nested"), {
      recursive: true,
    });
    writeFileSync(
      join(cwd, ".github/pull_request_TEMPLATE/nested/feat.md"),
      "Nested",
    );
    writeFileSync(join(cwd, ".github/PULL_REQUEST_TEMPLATE.TXT"), "Default");
    writeFileSync(join(cwd, ".github/pull_request_TEMPLATE/FeAt.TxT"), "Type");
    symlinkSync("FeAt.TxT", join(cwd, ".github/pull_request_TEMPLATE/feat.md"));
    symlinkSync(
      ".github/pull_request_TEMPLATE",
      join(cwd, "PULL_REQUEST_TEMPLATE"),
    );
    mkdirSync(join(cwd, "other"));
    writeFileSync(join(cwd, "other/PULL_REQUEST_TEMPLATE.md"), "Other");
    symlinkSync("other", join(cwd, "docs"));
    expect(
      document(run(["--json", "--dry-run", "--type=feat"])).result?.body,
    ).toBe("Type");
    expect(
      document(run(["--json", "--dry-run", "--type=chore"])).result?.body,
    ).toBe("Default");
    expect(
      document(
        run([
          "--json",
          "--dry-run",
          "--template=PULL_REQUEST_TEMPLATE/FeAt.TxT",
        ]),
        false,
      ).error_code,
    ).toBe("TEMPLATE_INVALID");
  },
);

it("validates PR config and prefers the repo's mapping over home's", () => {
  templates();
  const config = (path: string) =>
    JSON.stringify({ pull_request: { templates: { feat: path } } });
  writeFileSync(
    join(home, ".better-commits.json"),
    config(".github/pull_request_template.md"),
  );
  const flags = ["--json", "--dry-run", "--type=feat"];
  expect(document(run(flags)).result?.body).toBe("Default template\n");
  const local = join(cwd, ".better-commits.jsonc");
  writeFileSync(local, config(".github/PULL_REQUEST_TEMPLATE/fix.md"));
  expect(document(run(flags)).result).toMatchObject({
    template_source: "config",
    body: "fix template\n",
  });
  writeFileSync(local, config("../feat.md"));
  expect(document(run(flags), false)).toMatchObject({
    error_code: "CONFIG_INVALID",
    error: expect.stringContaining("pull_request.templates.feat"),
  });
});

it("reports an invalid home config even when a repo config exists", () => {
  writeFileSync(join(home, ".better-commits.json"), "invalid JSON");
  writeFileSync(join(cwd, ".better-commits.json"), "{}");
  expect(document(run(["--json", "--dry-run"]), false)).toMatchObject({
    error_code: "CONFIG_INVALID",
    error: expect.stringContaining(home),
  });
});

it("uses the configured ticket layout when selecting the representative commit", () => {
  templates();
  git("checkout", "-qb", "topic");
  writeFileSync(
    join(cwd, ".better-commits.json"),
    JSON.stringify({
      check_ticket: { title_position: "before-colon", surround: "[]" },
    }),
  );
  commit("fix(ui) [DEMO-8]: fix it");
  commit("docs: later");
  expect(document(run(["--json", "--dry-run"]))).toMatchObject({
    state: { type: "fix", type_source: "branch_commits", ticket: "DEMO-8" },
    result: {
      template: ".github/PULL_REQUEST_TEMPLATE/fix.md",
      title: "fix(ui) [DEMO-8]: fix it",
    },
  });
});

it("describes all paths but parses only the selected template", () => {
  templates();
  writeFileSync(
    join(cwd, ".github/PULL_REQUEST_TEMPLATE/feat.md"),
    "## Context\n{{ticket}} {{why}}\n",
  );
  writeFileSync(
    join(cwd, ".github/PULL_REQUEST_TEMPLATE/docs.md"),
    "{{why?}} {{why}}",
  );
  const outcome = run(["--describe", "--json", "--type=feat"]);
  expect(document(outcome)).toMatchObject({
    result: {
      kind: "describe",
      template: ".github/PULL_REQUEST_TEMPLATE/feat.md",
      template_source: "type",
      templates: [
        ".github/pull_request_template.md",
        ".github/PULL_REQUEST_TEMPLATE/docs.md",
        ".github/PULL_REQUEST_TEMPLATE/feat.md",
        ".github/PULL_REQUEST_TEMPLATE/fix.md",
      ],
      fields: [
        {
          name: "ticket",
          flag: "--var-ticket",
          kind: "text",
          required: false,
          value: null,
          source: null,
        },
        {
          name: "why",
          flag: "--var-why",
          kind: "text",
          required: true,
          value: null,
          source: null,
        },
      ],
      ready: false,
      body: null,
      gh_argv: null,
      gh_cwd: null,
    },
  });
  expect(
    document(run(["--describe", "--json", "--type=docs"]), false),
  ).toMatchObject({
    error_code: "TEMPLATE_INVALID",
    error: expect.stringContaining("docs.md"),
  });
  expect(run(["--describe", "--type=feat"])).toMatchObject({
    status: 0,
    stdout: "",
    stderr: expect.stringContaining("--var-why (required)"),
  });
  expect(existsSync(gh_log)).toBe(false);
});

it("describes a field from the comment right above it and leaves the body as written", () => {
  const template =
    "## Why\n<!-- What breaks without this change? -->\n{{why}}\n\n<!-- Not adjacent -->\n\n{{notes?}}\n";
  writeFileSync(join(cwd, "pull_request_template.md"), template);
  const fields = document(run(["--describe", "--json"])).result?.fields;
  expect(fields).toEqual([
    {
      name: "why",
      flag: "--var-why",
      kind: "text",
      required: true,
      value: null,
      source: null,
      description: "What breaks without this change?",
    },
    {
      name: "notes",
      flag: "--var-notes",
      kind: "text",
      required: false,
      value: null,
      source: null,
    },
  ]);
  expect(fields?.[1]).not.toHaveProperty("description");
  expect(
    document(run(["--json", "--dry-run", "--var-why=Faster builds"])).result
      ?.body,
  ).toBe(
    template.replace("{{why}}", "Faster builds").replace("{{notes?}}", ""),
  );
  const { stderr } = run(["--describe"]);
  const at = (text: string) => stderr.indexOf(text);
  expect(at("--var-why (required)")).toBeGreaterThan(-1);
  expect(at("--var-why (required)")).toBeLessThan(
    at("What breaks without this change?"),
  );
  expect(at("What breaks without this change?")).toBeLessThan(
    at("--var-notes (optional)"),
  );
  expect(stderr).not.toContain("Not adjacent");
  expect(existsSync(gh_log)).toBe(false);
});

it.each(["`<!--`", "\\<!--"])(
  "won't create after a literal comment opener hides no fields (%j)",
  (example) => {
    writeFileSync(
      join(cwd, "pull_request_template.md"),
      `${example}\n\n{{root_cause}}\n{{TICKET}}\n`,
    );
    const outcome = run(["--json"]);
    expect(document(outcome, false)).toMatchObject({
      error_code: "MISSING_VARIABLES",
      error: expect.stringContaining("--var-root-cause"),
      result: {
        missing: ["root_cause"],
        gh_argv: null,
        warnings: [expect.stringContaining("{{TICKET}} isn't a field")],
      },
    });
    expect(outcome.stderr).toContain("lowercase snake_case");
    expect(existsSync(gh_log)).toBe(false);
  },
);

it("prints static help outside a repository without reading config", () => {
  writeFileSync(join(home, ".better-commits.json"), "invalid JSON");
  const outcome = run(["--json", "--help"], home);
  expect(outcome).toMatchObject({
    status: 0,
    stderr: "",
    stdout: expect.stringContaining("better-pull-request [options]"),
  });
  expect(document(run(["--json", "--version"], home))).toMatchObject({
    state: null,
    result: null,
    error_code: null,
  });
  rmSync(join(home, ".better-commits.json"));
  expect(document(run(["--json", "--dry-run"], home), false).error_code).toBe(
    "GIT_ERROR",
  );
});

it("reports strict flag errors in JSON and requires an explicit script mode", () => {
  expect(document(run(["--json", "--types=feat"]), false)).toMatchObject({
    error_code: "INVALID_ARGUMENT",
    error: expect.stringContaining("Unknown flag"),
  });
  expect(run([])).toMatchObject({
    status: 1,
    stdout: "",
    stderr: expect.stringContaining(
      "Use --json --dry-run to preview, or --json to create.",
    ),
  });
  expect(existsSync(gh_log)).toBe(false);
});

it("defaults draft from home only when the repo has no draft preference", () => {
  writeFileSync(
    join(home, ".better-commits.json"),
    JSON.stringify({ pull_request: { draft: true } }),
  );
  const path = join(cwd, ".better-commits.json");
  const argv = ["--json", "--dry-run"];
  writeFileSync(path, "{}");
  expect(document(run(argv)).result?.gh_argv).toContain("--draft");
  writeFileSync(path, JSON.stringify({ pull_request: { draft: false } }));
  expect(document(run(argv)).result?.gh_argv).not.toContain("--draft");
});

it("uses origin/HEAD as a compare hint, not a gh target or push check", () => {
  git("branch", "-m", "trunk");
  git("update-ref", "refs/remotes/origin/trunk", "HEAD");
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk");
  git("checkout", "-qb", "feat/topic");
  commit("feat: topic");
  git("update-ref", "refs/remotes/fork/feat/topic", "HEAD");
  git("config", "branch.feat/topic.remote", "fork");
  git("config", "branch.feat/topic.merge", "refs/heads/feat/topic");
  const outcome = run([
    "--json",
    "--dry-run",
    "--repo=other/repo",
    "--head=fork:feat/topic",
  ]);
  expect(document(outcome)).toMatchObject({
    state: {
      base: null,
      compare: { ref: "refs/remotes/origin/trunk", commit_count: 1 },
    },
    result: {
      gh_argv: [
        "gh",
        "pr",
        "create",
        "--title",
        "feat: topic",
        "--body-file",
        "-",
        "--head",
        "fork:feat/topic",
        "--repo",
        "other/repo",
      ],
    },
  });
  expect(outcome.stderr).toContain("1 commit since origin/trunk");
  expect(outcome.stderr).not.toMatch(/pushed|in.sync|refs\/remotes\//);
  expect(existsSync(gh_log)).toBe(false);
});

it.skipIf(process.platform === "win32")(
  "passes the preview argv, cwd and body to the fake gh once",
  () => {
    git("checkout", "-qb", "feat/topic");
    commit("feat: topic");
    git("config", "branch.feat/topic.gh-merge-base", "main");
    git("checkout", "--quiet", "--detach");
    expect(document(run(["--json", "--dry-run"]), false).error).toContain(
      "Pass --head",
    );
    const title = 'Keep "quotes" and $(touch expanded) literal';
    const body = "Test body\r\n$HOME\r\n";
    writeFileSync(join(cwd, "pull_request_template.md"), body);
    writeFileSync(
      join(cwd, ".better-commits.json"),
      JSON.stringify({ pull_request: { draft: true } }),
    );
    const directory = join(cwd, "nested");
    mkdirSync(directory);
    const args = [
      "--json",
      "--head=owner:feat/topic",
      "--repo=owner/repo",
      `--title=${title}`,
    ];
    const plan = document(run([...args, "--dry-run"], directory));
    expect(plan.result?.gh_argv).toContain("--draft");
    expect(existsSync(gh_log)).toBe(false);
    const created = document(run([...args, "--no-draft"], directory));
    const argv = [
      "pr",
      "create",
      "--title",
      title,
      "--body-file",
      "-",
      "--head",
      "owner:feat/topic",
      "--base",
      "main",
      "--repo",
      "owner/repo",
    ];
    expect(created.result).toMatchObject({
      kind: "create",
      created: true,
      gh_argv: ["gh", ...argv],
      gh_cwd: cwd,
      body,
      url: "https://example.invalid/owner/repo/pull/42",
      number: 42,
    });
    expect(JSON.parse(readFileSync(gh_log, "utf8"))).toEqual({
      argv,
      cwd,
      body,
      prompts_disabled: "1",
    });
    expect(existsSync(join(cwd, "expanded"))).toBe(false);
  },
);

it.skipIf(process.platform === "win32").each([
  ["fail", "GH_FAILED", null],
  ["partial", "GH_FAILED", true],
  ["unknown", "GH_RESULT_UNKNOWN", null],
] as const)("keeps the plan when fake gh reports %s", (mode, code, created) => {
  env.TEST_GH_MODE = mode;
  const outcome = run(["--json", "--head=owner:main"]);
  const payload = document(outcome, false);
  expect(payload).toMatchObject({
    error_code: code,
    result: {
      title: "Initial commit",
      created,
      number: created ? 42 : null,
      url: created ? "https://example.invalid/owner/repo/pull/42" : null,
    },
  });
  expect(readFileSync(gh_log, "utf8").trim().split("\n")).toHaveLength(1);
  if (code === "GH_FAILED") {
    expect(outcome.stderr).toContain("head missing");
    expect(payload.error).toContain("head missing");
    expect(payload.error).toContain("Push the head branch first");
    expect(payload.error).not.toContain("git push");
  }
});

it.skipIf(process.platform === "win32")(
  "takes the persisted subject and body from a real better-commits document and binds it to head",
  () => {
    templates();
    git("checkout", "-qb", "feat/topic");
    commit("feat: branch start");
    writeFileSync(
      join(cwd, ".github/PULL_REQUEST_TEMPLATE/docs.md"),
      "{{ticket}} {{scope}} {{description}}\n{{body}}\n{{closes}}\n",
    );
    const hooks = join(cwd, ".git/hooks");
    mkdirSync(hooks, { recursive: true });
    writeFileSync(
      join(hooks, "commit-msg"),
      "#!/bin/sh\nprintf 'docs(lib)!: DEMO-77 rewritten by hook\\n\\nSaved body\\n\\nHooked: yes\\n' > \"$1\"\n",
      { mode: 0o755 },
    );
    writeFileSync(join(cwd, ".better-commits.jsonc"), "{}");
    writeFileSync(join(cwd, "parser.txt"), "changes\n");
    git("add", "parser.txt");
    const producer = fileURLToPath(new URL("./index.ts", import.meta.url));
    const input = execFileSync(
      process.execPath,
      [
        "--import",
        tsx,
        producer,
        "--json",
        "--type=feat",
        "--scope=app",
        "--ticket=DEMO-9",
        "--title=intended title",
        "--body=Planned body",
        "--closes",
      ],
      { cwd, env, encoding: "utf8", stdio: "pipe" },
    );
    expect(JSON.parse(input)).toMatchObject({
      state: { type: "feat" },
      result: { branch: "feat/topic", sha: git("rev-parse", "HEAD") },
    });
    expect(document(run(["--json", "--dry-run"], cwd, input))).toMatchObject({
      state: { type: "docs", type_source: "stdin", input: "better-commits" },
      result: {
        title: "docs(lib)!: DEMO-77 rewritten by hook",
        template: ".github/PULL_REQUEST_TEMPLATE/docs.md",
        body: "DEMO-77 lib rewritten by hook\nSaved body\n\nHooked: yes\nCloses:\n",
      },
    });
    expect(run([], cwd, input)).toMatchObject({
      status: 1,
      stdout: "",
      stderr: expect.stringContaining("needs a terminal"),
    });
    git("checkout", "-qb", "docs/foreign");
    expect(document(run(["--json"], cwd, input), false)).toMatchObject({
      error_code: "INPUT_INVALID",
      error: expect.stringContaining("not docs/foreign"),
    });
    git("checkout", "-q", "feat/topic");
    commit("fix: later");
    expect(document(run(["--json"], cwd, input), false)).toMatchObject({
      error_code: "INPUT_INVALID",
      error: expect.stringContaining("SHA"),
    });
    expect(existsSync(gh_log)).toBe(false);
  },
);

it("rejects empty pipes and redirected files on create but plans with a warning", () => {
  // A failed upstream process can close the pipe without writing anything.
  expect(document(run(["--json"], cwd, ""), false)).toMatchObject({
    error_code: "INPUT_INVALID",
    error: expect.stringContaining("--no-stdin"),
  });
  const path = join(root, "input.json");
  writeFileSync(path, "");
  const fd = openSync(path, "r");
  try {
    expect(document(run(["--json"], cwd, fd), false).error_code).toBe(
      "INPUT_INVALID",
    );
  } finally {
    closeSync(fd);
  }
  expect(document(run(["--json", "--dry-run"], cwd, " "))).toMatchObject({
    state: { input: null },
    result: { warnings: [expect.stringContaining("Stdin is empty")] },
  });
  expect(
    document(run(["--json", "--dry-run", "--no-stdin"], cwd, "garbage")),
  ).toMatchObject({ state: { input: null }, result: { warnings: [] } });
  expect(existsSync(gh_log)).toBe(false);
});

it.skipIf(process.platform === "win32")(
  "accepts /dev/null as ad hoc but refuses /dev/zero before calling fake gh",
  () => {
    const from_device = (path: string) => {
      const fd = openSync(path, "r");
      try {
        return run(["--json"], cwd, fd);
      } finally {
        closeSync(fd);
      }
    };
    expect(document(from_device("/dev/zero"), false)).toMatchObject({
      error_code: "INPUT_INVALID",
      error: expect.stringContaining("--no-stdin"),
    });
    expect(existsSync(gh_log)).toBe(false);
    expect(document(from_device("/dev/null"))).toMatchObject({
      state: { input: null },
      result: { created: true },
    });
    expect(readFileSync(gh_log, "utf8").trim().split("\n")).toHaveLength(1);
  },
);

it("bounds redirected input at 16 MiB, allowing a real envelope's escaped captures", () => {
  const path = join(root, "input.json");
  const capture = "\0".repeat(1024 * 1024);
  writeFileSync(
    path,
    JSON.stringify({
      schema_version: 1,
      version: "1.2.3",
      tool: "better-commits",
      command: "commit",
      dry_run: false,
      ok: true,
      error: null,
      state: {},
      result: {
        branch: "main",
        sha: git("rev-parse", "HEAD"),
        committed: true,
        message: "feat: actual",
        planned_message: "feat: actual",
        output: capture,
        stderr: capture,
      },
    }),
  );
  const from_file = () => {
    const fd = openSync(path, "r");
    try {
      return run(["--json", "--dry-run"], cwd, fd);
    } finally {
      closeSync(fd);
    }
  };
  expect(document(from_file()).state?.input).toBe("better-commits");
  truncateSync(path, 16 * 1024 * 1024 + 1);
  expect(document(from_file(), false)).toMatchObject({
    error_code: "INPUT_INVALID",
    error: expect.stringContaining("16 MiB"),
  });
  expect(
    document(run(["--json", "--dry-run"], cwd, Buffer.from([255])), false),
  ).toMatchObject({
    error_code: "INPUT_INVALID",
    error: expect.stringContaining("UTF-8"),
  });
  expect(existsSync(gh_log)).toBe(false);
});
