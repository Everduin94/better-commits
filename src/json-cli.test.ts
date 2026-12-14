import { execFileSync, spawn } from "node:child_process";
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
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const entries = { commit: "index.ts", branch: "branch.ts" } as const;
const tools = { commit: "better-commits", branch: "better-branch" } as const;
type Command = keyof typeof entries;
// Vitest's transformed import.meta doesn't expose Node's import.meta.resolve.
const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const { version } = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

const configFile = ".better-commits.jsonc";
const description = "json-integration";
const branchName = `feat/${description}`;
const branchArgs = ["--type", "feat", "--description", description];
const title = 'Keep $HOME and "quoted text" literal';
const commitArgs = ["--type", "feat", "--title", title];
const plannedMessage = `feat: ${title}`;

let root: string;
let repo: string;
let home: string;
let worktree: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "better commits-json-")));
  repo = join(root, "repo");
  home = join(root, "home");
  worktree = join(root, `repo-${description}`);
  mkdirSync(repo);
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
    LC_ALL: "C",
    NO_COLOR: "1",
    NODE_OPTIONS: "",
  };
  git(["init", "--quiet", "--initial-branch=main", "--template="]);
  git(["config", "user.name", "JSON CLI Tests"]);
  git(["config", "user.email", "json-cli@example.invalid"]);
  git(["commit", "--quiet", "--allow-empty", "-m", "Initial commit"]);
  config({});
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function git(args: string[], cwd = repo): string {
  return execFileSync("git", args, {
    cwd,
    env,
    encoding: "utf8",
    stdio: "pipe",
  }).trimEnd();
}

function config(value: Record<string, unknown>): void {
  writeFileSync(join(repo, configFile), JSON.stringify(value));
}

function stageFile(): void {
  writeFileSync(join(repo, "staged.txt"), "staged for JSON CLI\n");
  git(["add", "staged.txt"]);
}

function gitHook(name: string, script: string): void {
  const hooks = join(repo, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}

type Outcome = {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
};

function run(command: Command, args: string[], cwd = repo): Promise<Outcome> {
  const path = fileURLToPath(new URL(entries[command], import.meta.url));
  return new Promise((resolve, reject) => {
    // Real async pipes expose premature process.exit() cutting off a document.
    const child = spawn(
      process.execPath,
      ["--import", tsx, path, "--json", ...args],
      { cwd, env, stdio: ["ignore", "pipe", "pipe"], timeout: 10_000 },
    );
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code, signal) =>
      resolve({ code, signal, stdout, stderr }),
    );
  });
}

function expectDocument(
  command: Command,
  outcome: Outcome,
  { ok, dryRun = false }: { ok: boolean; dryRun?: boolean },
) {
  expect(outcome.signal).toBeNull();
  expect(outcome.code, outcome.stderr.slice(-500)).toBe(ok ? 0 : 1);
  const payload = JSON.parse(outcome.stdout) as {
    error: string | null;
    result: { git_argv: string[]; stderr: string } | null;
  };
  expect(payload).toMatchObject({
    schema_version: 1,
    tool: tools[command],
    command,
    version,
    ok,
    dry_run: dryRun,
    error: ok ? null : expect.any(String),
  });
  expect(payload).toHaveProperty("state");
  expect(payload).toHaveProperty("result");
  return payload;
}

describe.each(["commit", "branch"] as const)("%s JSON startup", (command) => {
  function args() {
    return command === "commit" ? commitArgs : branchArgs;
  }

  it.each([
    ["malformed JSONC", '{"cache_last_value":', /jsonc/i],
    ["schema-invalid config", '{"cache_last_value":"yes"}', /cache_last_value/],
  ])(
    "reports %s in a single error document",
    async (_name, contents, error) => {
      writeFileSync(join(repo, configFile), contents);
      const payload = expectDocument(command, await run(command, args()), {
        ok: false,
      });
      expect(payload).toMatchObject({ state: null, result: null });
      expect(payload.error).toMatch(error);
    },
  );

  it("reports a default-config write failure before prompts run", async () => {
    rmSync(join(repo, configFile));
    rmSync(home, { recursive: true });
    // A regular file prevents writes even when tests are run as root.
    writeFileSync(home, "not a directory");
    const payload = expectDocument(command, await run(command, args()), {
      ok: false,
    });
    expect(payload).toMatchObject({ state: null, result: null });
    expect(payload.error).toContain(configFile);
  });

  it("returns the version envelope without an operation result", async () => {
    const payload = expectDocument(command, await run(command, ["--version"]), {
      ok: true,
    });
    expect(payload).toMatchObject({ state: null, result: null });
  });

  it("keeps --help as plain text", async () => {
    const outcome = await run(command, ["--help"]);
    expect(outcome.signal).toBeNull();
    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toContain(tools[command]);
    expect(outcome.stdout).toContain("CLI FLAGS");
    expect(() => JSON.parse(outcome.stdout)).toThrow(SyntaxError);
  });
});

describe.skipIf(process.platform === "win32")("JSON shell hooks", () => {
  it.each(["branch", "worktree"] as const)(
    "preserves the completed %s operation when its configured post-hook fails",
    async (checkout) => {
      const hookMessage = `${checkout} post-hook ran`;
      config({
        [`${checkout}_post_commands`]: [
          `printf '%s\\n' '${hookMessage}'; touch post-hook-ran; exit 23`,
        ],
      });
      const outcome = await run("branch", [
        ...branchArgs,
        "--checkout",
        checkout,
      ]);
      const payload = expectDocument("branch", outcome, { ok: false });
      const isWorktree = checkout === "worktree";
      const checkoutPath = isWorktree ? worktree : repo;
      expect(payload.error).toMatch(/post|exit|failed/i);
      expect(payload).toMatchObject({ state: { description, checkout } });
      expect(payload.result).toMatchObject({
        branch: branchName,
        checkout,
        created: true,
        would_create_branch: true,
        worktree_created: isWorktree,
        worktree_path: isWorktree ? worktree : null,
        git_cwd: repo,
      });
      expect(payload.result?.git_argv.slice(0, 2)).toEqual([
        "git",
        isWorktree ? "worktree" : "checkout",
      ]);
      expect(outcome.stderr).toContain(hookMessage);
      expect(payload.result?.stderr).not.toContain(hookMessage);
      expect(existsSync(join(checkoutPath, "post-hook-ran"))).toBe(true);
      expect(git(["branch", "--show-current"], checkoutPath)).toBe(branchName);
    },
  );

  it.each(["branch", "worktree"] as const)(
    "reports Git's completed %s when the native post-checkout hook exits nonzero",
    async (checkout) => {
      gitHook(
        "post-checkout",
        "printf 'native post-checkout failed\\n' >&2\nexit 37",
      );
      const outcome = await run("branch", [
        ...branchArgs,
        "--checkout",
        checkout,
      ]);
      const payload = expectDocument("branch", outcome, { ok: false });
      const isWorktree = checkout === "worktree";
      expect(payload.result).toMatchObject({
        branch: branchName,
        created: true,
        worktree_created: isWorktree,
        stderr: expect.stringContaining("native post-checkout failed"),
      });
      expect(
        git(["branch", "--show-current"], isWorktree ? worktree : repo),
      ).toBe(branchName);
    },
  );

  it("returns the full large Git hook rejection without truncating stdout", async () => {
    stageFile();
    const head = git(["rev-parse", "HEAD"]);
    const rejection = `reject-start\n${"0".repeat(256 * 1024)}\nreject-end`;
    gitHook(
      "pre-commit",
      "printf 'reject-start\\n%0262144d\\nreject-end\\n' 0 >&2\nexit 1",
    );
    const outcome = await run("commit", commitArgs);
    const payload = expectDocument("commit", outcome, { ok: false });
    expect(payload.result).toMatchObject({
      committed: false,
      message: null,
      planned_message: plannedMessage,
      sha: null,
    });
    expect(
      payload.result?.stderr.includes(rejection),
      "Git stderr in result",
    ).toBe(true);
    expect(outcome.stderr.includes(rejection), "Git stderr relayed").toBe(true);
    expect(git(["rev-parse", "HEAD"])).toBe(head);
  });

  it("drains and caps noisy Git stderr without killing a successful commit", async () => {
    stageFile();
    gitHook("pre-commit", "printf '%01100000d' 0 >&2");
    const outcome = await run("commit", commitArgs);
    const payload = expectDocument("commit", outcome, { ok: true });
    expect(payload.result).toMatchObject({
      committed: true,
      sha: git(["rev-parse", "HEAD"]),
      output_truncated: false,
      stderr_truncated: true,
    });
    expect(payload.result?.stderr.length).toBe(1024 * 1024);
    expect(outcome.stderr).toContain("Git stderr exceeded 1 MiB");
  });

  it("reports the persisted message and full SHA after a real commit on detached HEAD", async () => {
    git(["checkout", "--quiet", "--detach"]);
    stageFile();
    // FilePromptCache cannot read or create a directory under this path.
    writeFileSync(join(home, ".config"), "not a cache directory");
    config({ cache_last_value: true });
    gitHook(
      "commit-msg",
      "printf '\\nHooked: yes\\n' >> \"$1\"\nprintf 'hook diagnostic\\n' >&2",
    );
    const outcome = await run("commit", commitArgs);
    const payload = expectDocument("commit", outcome, { ok: true });
    const actualMessage = `${plannedMessage}\n\nHooked: yes`;
    expect(git(["log", "-1", "--format=%B"])).toBe(actualMessage);
    expect(payload).toMatchObject({ state: { title } });
    expect(payload.result).toMatchObject({
      committed: true,
      message: actualMessage,
      planned_message: plannedMessage,
      sha: git(["rev-parse", "HEAD"]),
      branch: null,
      git_cwd: repo,
      output: expect.stringContaining(plannedMessage),
      stderr: expect.stringContaining("hook diagnostic"),
    });
    expect(payload.result?.git_argv.slice(0, 2)).toEqual(["git", "commit"]);
    expect(payload.result?.git_argv).toContain(plannedMessage);
    expect(outcome.stderr).toContain("hook diagnostic");
  });

  it("creates a real worktree for an existing branch and runs its post-hook there", async () => {
    git(["branch", branchName]);
    config({ worktree_post_commands: ["printf 'ready' > post-hook-ran"] });
    const outcome = await run("branch", [
      ...branchArgs,
      "--checkout",
      "worktree",
    ]);
    const payload = expectDocument("branch", outcome, { ok: true });
    expect(payload.result).toMatchObject({
      branch: branchName,
      checkout: "worktree",
      created: false,
      would_create_branch: false,
      worktree_created: true,
      worktree_path: worktree,
      git_cwd: repo,
      output: expect.stringContaining("HEAD is now at"),
      stderr: expect.stringContaining("Preparing worktree"),
    });
    expect(payload.result?.git_argv.slice(0, 3)).toEqual([
      "git",
      "worktree",
      "add",
    ]);
    expect(outcome.stderr).toContain("Preparing worktree");
    expect(git(["branch", "--show-current"], worktree)).toBe(branchName);
    expect(git(["branch", "--show-current"])).toBe("main");
    expect(readFileSync(join(worktree, "post-hook-ran"), "utf8")).toBe("ready");
  });
});

it("plans a commit in a dry run without updating HEAD or consuming staged changes", async () => {
  stageFile();
  const head = git(["rev-parse", "HEAD"]);
  const payload = expectDocument(
    "commit",
    await run("commit", [...commitArgs, "--dry-run"]),
    {
      ok: true,
      dryRun: true,
    },
  );
  expect(payload.result).toMatchObject({
    committed: false,
    message: null,
    planned_message: plannedMessage,
    sha: null,
    branch: "main",
    git_cwd: repo,
  });
  expect(payload.result?.git_argv).toContain("--dry-run");
  expect(git(["rev-parse", "HEAD"])).toBe(head);
  expect(git(["diff", "--cached", "--name-only"])).toBe("staged.txt");
});

it("returns replayable worktree args and an absolute path from a subdirectory", async () => {
  const nested = join(repo, "subdir with spaces");
  mkdirSync(nested);
  const folder = `repo-${description}`;
  const target = join(root, "trees with spaces", folder);
  config({ worktrees: { base_path: "../trees with spaces" } });
  const outcome = await run(
    "branch",
    [
      ...branchArgs,
      "--git-dir=../.git",
      "--work-tree=..",
      "--checkout=worktree",
      "--dry-run",
    ],
    nested,
  );
  const payload = expectDocument("branch", outcome, { ok: true, dryRun: true });

  expect(payload.result).toMatchObject({
    created: false,
    would_create_branch: true,
    worktree_created: false,
    worktree_path: target,
    git_cwd: repo,
  });
  expect(existsSync(target)).toBe(false);
  const args = [
    `--git-dir=${join(repo, ".git")}`,
    `--work-tree=${repo}`,
    "worktree",
    "add",
    "-b",
    branchName,
    `../trees with spaces/${folder}`,
  ];
  expect(payload.result?.git_argv).toEqual(["git", ...args]);
  git(args);
  expect(git(["branch", "--show-current"], target)).toBe(branchName);
});

it("plans a new branch and worktree in a dry run without creating either", async () => {
  const args = [...branchArgs, "--checkout", "worktree", "--dry-run"];
  const payload = expectDocument("branch", await run("branch", args), {
    ok: true,
    dryRun: true,
  });
  expect(payload.result).toMatchObject({
    branch: branchName,
    created: false,
    would_create_branch: true,
    worktree_created: false,
    worktree_path: worktree,
  });
  expect(git(["branch", "--list", branchName])).toBe("");
  expect(git(["branch", "--show-current"])).toBe("main");
  expect(existsSync(worktree)).toBe(false);
});
