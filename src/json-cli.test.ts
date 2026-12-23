import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Handoff } from "./utils/handoff";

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
  initRepo(repo, "Initial commit");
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

function initRepo(cwd: string, message: string): void {
  git(["init", "--quiet", "--initial-branch=main", "--template="], cwd);
  git(["config", "user.name", "JSON CLI Tests"], cwd);
  git(["config", "user.email", "json-cli@example.invalid"], cwd);
  git(["commit", "--quiet", "--allow-empty", "-m", message], cwd);
}

function config(value: Record<string, unknown>, cwd = repo): void {
  writeFileSync(join(cwd, configFile), JSON.stringify(value));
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

function run(
  command: Command,
  args: string[],
  cwd = repo,
  json = true,
  input?: string,
): Promise<Outcome> {
  return launch(command, args, cwd, json, input).completion;
}

function launch(
  command: Command,
  args: string[],
  cwd = repo,
  json = true,
  input?: string,
) {
  const path = fileURLToPath(new URL(entries[command], import.meta.url));
  const argv = ["--import", tsx, path];
  if (json) argv.push("--json");
  argv.push(...args);
  // Real async pipes expose premature process.exit() cutting off a document.
  const child = spawn(process.execPath, argv, {
    cwd,
    env,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    timeout: 10_000,
  });
  child.stdin?.end(input);
  const completion = new Promise<Outcome>((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr?.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code, signal) =>
      resolve({ code, signal, stdout, stderr }),
    );
  });
  return { child, completion };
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
    result: { git_argv: string[]; git_cwd: string; stderr: string } | null;
    handoff?: Handoff | null;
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
      expect(payload).toMatchObject({
        state: null,
        result: null,
        handoff: null,
      });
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
    expect(payload).toMatchObject({ state: null, result: null, handoff: null });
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

it("better-commits accepts unknown pull_request config keys", async () => {
  config({ pull_request: { future_key: "ignore" } });
  stageFile();
  expectDocument("commit", await run("commit", [...commitArgs, "--dry-run"]), {
    ok: true,
    dryRun: true,
  });
  const help = await run("commit", ["--help"]);
  expect(help.stdout).toMatch(/ADDITIONAL COMMANDS[\s\S]*better-pull-request/);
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
      expect(payload.handoff).toBeNull();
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
    expect(payload.handoff).toBeNull();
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
    // A PR needs a branch; the commit itself still succeeded.
    expect(payload.handoff).toMatchObject({
      command: "better-pull-request",
      error: expect.stringContaining("Detached HEAD"),
    });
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

it
  .skipIf(process.platform === "win32")
  .each(["native pre-commit", "configured post-checkout"] as const)(
  "interrupts %s and its grandchildren without continuing the workflow",
  async (kind) => {
    const native = kind === "native pre-commit";
    const initial_head = git(["rev-parse", "HEAD"]);
    env.BETTER_COMMITS_TEST_NODE = process.execPath;
    writeFileSync(
      join(repo, "signal-worker.cjs"),
      `
    const fs = require("node:fs");
    if (process.argv.includes("--ignore-term")) process.on("SIGTERM", () => {});
    fs.writeFileSync("worker.pid.tmp", String(process.pid));
    fs.renameSync("worker.pid.tmp", "worker.pid");
    setTimeout(() => fs.writeFileSync("delayed-marker", "worker survived"), 2_000);
  `,
    );
    const script = [
      'printf "%s" "$$" > hook.pid',
      `"$BETTER_COMMITS_TEST_NODE" ./signal-worker.cjs ${native ? "" : "--ignore-term"}`,
      "touch current-hook-continued",
    ].join("\n");
    if (native) {
      stageFile();
      gitHook("pre-commit", script);
      gitHook("post-commit", "touch later-workflow-ran");
    } else {
      config({ branch_post_commands: [script, "touch later-workflow-ran"] });
    }

    const { child, completion } = native
      ? launch("commit", commitArgs)
      : launch("branch", [...branchArgs, "--checkout=branch"]);
    let outcome: Outcome | undefined;
    void completion.then(
      (value) => {
        outcome = value;
      },
      () => {},
    );
    let passed = false;
    try {
      await vi.waitFor(
        () => expect(existsSync(join(repo, "worker.pid"))).toBe(true),
        { timeout: 4_000 },
      );
      expect(child.kill("SIGTERM")).toBe(true);
      await vi.waitFor(
        () =>
          expect(
            outcome,
            "CLI did not close promptly after SIGTERM",
          ).toBeDefined(),
        { timeout: 800 },
      );
      expect(outcome).toMatchObject({ code: 143, signal: null, stdout: "" });

      // Wait past the worker's deadline, even if the CLI has already exited.
      await delay(2_100);
      for (const file of [
        "delayed-marker",
        "current-hook-continued",
        "later-workflow-ran",
      ]) {
        expect(existsSync(join(repo, file)), file).toBe(false);
      }
      expect(git(["rev-parse", "HEAD"])).toBe(initial_head);
      expect(git(["branch", "--show-current"])).toBe(
        native ? "main" : branchName,
      );
      passed = true;
    } finally {
      if (!passed) {
        // Only target fixture PIDs; never assume a broken implementation made a group.
        child.kill("SIGKILL");
        child.stdout?.destroy();
        child.stderr?.destroy();
        stopFixtureProcess(join(repo, "hook.pid"));
        stopFixtureProcess(join(repo, "worker.pid"));
      }
    }
  },
  10_000,
);

function stopFixtureProcess(pid_file: string): void {
  if (!existsSync(pid_file)) return;
  const pid = Number(readFileSync(pid_file, "utf8"));
  if (!Number.isInteger(pid) || pid < 2) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ESRCH"))
      throw error;
  }
}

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
  expect(payload.handoff).toBeNull();
  expect(git(["rev-parse", "HEAD"])).toBe(head);
  expect(git(["diff", "--cached", "--name-only"])).toBe("staged.txt");
});

it("commits a staged gitlink update even when the submodule is ignored by diff", async () => {
  const upstream = join(root, "submodule source");
  const submodule = join(repo, "submodule");
  mkdirSync(upstream);
  initRepo(upstream, "First submodule commit");
  git([
    "-c",
    "protocol.file.allow=always",
    "submodule",
    "add",
    "--quiet",
    upstream,
    "submodule",
  ]);
  git(["commit", "--quiet", "-m", "Add submodule"]);
  const old_link = git(["rev-parse", "HEAD:submodule"]);
  git(
    [
      "-c",
      "user.name=Submodule Test",
      "-c",
      "user.email=submodule@example.invalid",
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      "Submodule update",
    ],
    submodule,
  );
  const new_link = git(["rev-parse", "HEAD"], submodule);
  expect(new_link).not.toBe(old_link);
  git(["add", "--", "submodule"]);
  git(["config", "submodule.submodule.ignore", "all"]);
  expect(git(["diff", "--cached", "--name-only"])).toBe("");
  expect(
    git(["diff", "--cached", "--ignore-submodules=none", "--name-only"]),
  ).toBe("submodule");

  const payload = expectDocument("commit", await run("commit", commitArgs), {
    ok: true,
  });
  expect(payload.result).toMatchObject({
    committed: true,
    sha: git(["rev-parse", "HEAD"]),
  });
  expect(git(["rev-parse", "HEAD:submodule"])).toBe(new_link);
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
    `--git-dir=${nested}/../.git`,
    `--work-tree=${nested}/..`,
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

it.skipIf(process.platform === "win32").each([
  ["relative", "json"],
  ["absolute", "json"],
  ["relative", "human"],
  ["absolute", "human"],
] as const)(
  "follows symlink/.. in %s Git options for a real %s commit",
  async (style, mode) => {
    const caller = join(root, "caller with spaces");
    const outer = join(root, "outer");
    const decoy = join(caller, "actual");
    const target = join(outer, "actual");
    const endpoint = join(outer, "endpoint");
    mkdirSync(decoy, { recursive: true });
    mkdirSync(target, { recursive: true });
    mkdirSync(endpoint);
    symlinkSync(endpoint, join(caller, "link"), "dir");
    initRepo(decoy, "Decoy was here");
    initRepo(target, "Expected parent");
    for (const [cwd, file] of [
      [decoy, "decoy.txt"],
      [target, "target.txt"],
    ]) {
      config({}, cwd);
      writeFileSync(join(cwd, file), `${file}\n`);
      git(["add", file], cwd);
    }

    const options = (base: string) => [
      `--git-dir=${base}/.git`,
      `--work-tree=${base}`,
    ];
    const anchored = `${caller}/link/../actual`;
    const flags = options(style === "relative" ? "link/../actual" : anchored);
    const decoy_head = git(["rev-parse", "HEAD"], decoy);
    const target_head = git(["rev-parse", "HEAD"], target);
    expect(git([...flags, "rev-parse", "HEAD"], caller)).toBe(target_head);
    expect(git([...flags, "rev-parse", "--show-toplevel"], caller)).toBe(
      target,
    );

    const outcome = await run(
      "commit",
      [...commitArgs, ...flags, "--no-interactive"],
      caller,
      mode === "json",
    );
    const new_head = git(["rev-parse", "HEAD"], target);
    expect(new_head, outcome.stderr).not.toBe(target_head);
    expect(git(["rev-parse", "HEAD^"], target)).toBe(target_head);
    expect(git(["show", "--format=%s", "--name-only", "HEAD"], target)).toBe(
      `${plannedMessage}\n\ntarget.txt`,
    );
    expect(git(["rev-parse", "HEAD"], decoy)).toBe(decoy_head);
    expect(git(["diff", "--cached", "--name-only"], decoy)).toBe("decoy.txt");

    if (mode === "json") {
      const { result } = expectDocument("commit", outcome, { ok: true });
      assert(result);
      expect(result).toMatchObject({
        committed: true,
        sha: new_head,
        git_cwd: target,
        git_argv: ["git", ...options(anchored), "commit", "-m", plannedMessage],
      });
      // Replay the exact argv from its reported cwd, on the same disposable repo.
      git(["reset", "--soft", target_head], target);
      git(result.git_argv.slice(1), result.git_cwd);
      expect(git(["log", "-1", "--format=%B"], target)).toBe(plannedMessage);
      expect(git(["rev-parse", "HEAD"], decoy)).toBe(decoy_head);
    } else {
      expect(outcome).toMatchObject({ code: 0, signal: null, stdout: "" });
      expect(outcome.stderr).toContain("Commit Complete");
    }
  },
);

describe.skipIf(process.platform === "win32")(
  "human CLI shell and editor",
  () => {
    for (const shell of [
      "/bin/sh",
      "/bin/tcsh",
      "/bin/csh",
      "/usr/bin/fish",
      "/opt/homebrew/bin/fish",
    ]) {
      it.skipIf(!existsSync(shell))(
        `keeps a human commit message literal with ${shell} and infers from the overridden Git root`,
        async () => {
          const caller = join(root, "caller with spaces");
          mkdirSync(caller);
          const repo_with_spaces = join(root, "repo with spaces");
          // Using a relative git-dir plus work-tree from another directory is the
          // case that a shell string or process.chdir invalidates.
          mkdirSync(repo_with_spaces);
          git(["clone", "--quiet", repo, repo_with_spaces], caller);
          git(["checkout", "-b", "feat/TAC-123-app-branch"], repo_with_spaces);
          git(["config", "user.name", "CLI tests"], repo_with_spaces);
          git(
            ["config", "user.email", "cli@example.invalid"],
            repo_with_spaces,
          );
          writeFileSync(
            join(repo_with_spaces, configFile),
            JSON.stringify({
              commit_title: { max_size: 150 },
              overrides: { shell },
            }),
          );
          writeFileSync(
            join(repo_with_spaces, "staged.txt"),
            "staged elsewhere",
          );
          git(["add", "staged.txt"], repo_with_spaces);

          const human_title =
            'keep $HOME, $(touch expanded), "quotes"! and `touch ticks` *';
          const outcome = await run(
            "commit",
            [
              "--no-interactive",
              "--git-dir=../repo with spaces/.git",
              "--work-tree=../repo with spaces",
              `--title=${human_title}`,
              "--body=line one\\nline two",
            ],
            caller,
            false,
          );
          expect(outcome).toMatchObject({ code: 0, signal: null, stdout: "" });
          expect(outcome.stderr).toContain("Commit Complete");
          expect(git(["log", "-1", "--format=%B"], repo_with_spaces)).toBe(
            `feat(app): TAC-123 ${human_title}\n\nline one\nline two`,
          );
          expect(git(["log", "-1", "--format=%B"])).toBe("Initial commit");
          expect(existsSync(join(repo_with_spaces, "expanded"))).toBe(false);
          expect(existsSync(join(repo_with_spaces, "ticks"))).toBe(false);
        },
      );
    }

    it("runs Git's editor from an interactive human commit using the configured shell", async () => {
      const editor = join(root, "editor script");
      writeFileSync(
        editor,
        '#!/bin/sh\nprintf "\\nConfirmed in editor.\\n" >> "$1"\n',
        { mode: 0o755 },
      );
      env.GIT_EDITOR = `"${editor}"`;
      config({
        check_status: false,
        cache_last_value: false,
        commit_type: { enable: false },
        commit_scope: { enable: false },
        check_ticket: { infer_ticket: false, confirm_ticket: false },
        commit_body: { enable: false },
        commit_footer: { enable: false },
        confirm_with_editor: true,
        overrides: { shell: "/bin/sh" },
      });
      stageFile();
      const outcome = await run(
        "commit",
        ["--type=feat"],
        repo,
        false,
        "Editor input $HOME\r",
      );
      expect(outcome).toMatchObject({ code: 0, signal: null, stdout: "" });
      expect(outcome.stderr).toContain("Write a brief title");
      expect(outcome.stderr).not.toContain("Commit Preview");
      expect(git(["log", "-1", "--format=%B"])).toBe(
        "feat: Editor input $HOME\n\nConfirmed in editor.",
      );
    });
  },
);

it("treats end-of-input as interactive cancellation, not an unfinished top-level await", async () => {
  const outcome = await run("branch", [], repo, false);
  expect(outcome).toMatchObject({ code: 0, signal: null, stdout: "" });
  expect(git(["branch", "--list"])).toBe("* main");
});

it.skipIf(process.platform === "win32")(
  "expands configured hook tokens as data without evaluating branch values",
  async () => {
    // Exclude the ticket from the ref; the hook should still receive it exactly.
    const value = `x' "$HOME" $(touch should-not-exist) *`;
    config({
      branch_order: ["type", "description"],
      branch_pre_commands: ["printf '%s' {{TICKET}} > hook-value"],
    });
    const result = await run("branch", [...branchArgs, `--ticket=${value}`]);
    expectDocument("branch", result, { ok: true });
    expect(readFileSync(join(repo, "hook-value"), "utf8")).toBe(value);
    expect(existsSync(join(repo, "should-not-exist"))).toBe(false);
  },
);

it.skipIf(process.platform === "win32")(
  "adds a worktree from a bare repo and runs hooks in the respective explicit cwd",
  async () => {
    const bare = join(root, "bare.git");
    const target = join(root, `bare.git-${description}`);
    git(["clone", "--bare", "--quiet", repo, bare]);
    writeFileSync(
      join(bare, configFile),
      JSON.stringify({
        worktree_pre_commands: ["touch pre"],
        worktree_post_commands: ["touch post"],
      }),
    );
    const result = await run(
      "branch",
      [...branchArgs, "--checkout=worktree"],
      bare,
    );
    const payload = expectDocument("branch", result, { ok: true });
    expect(payload.result).toMatchObject({
      git_cwd: bare,
      worktree_created: true,
      worktree_path: target,
    });
    expect(existsSync(join(bare, "pre"))).toBe(true);
    expect(existsSync(join(target, "post"))).toBe(true);
    expect(existsSync(join(bare, "post"))).toBe(false);
    expect(git(["branch", "--show-current"], target)).toBe(branchName);
  },
);

it.skipIf(process.platform === "win32").each([false, true])(
  "finds the actual worktree when the path ascends through a symlink (native hook failed: %s)",
  async (native_failure) => {
    const actual_base = join(root, "actual");
    const target = join(actual_base, "trees", "new");
    mkdirSync(join(actual_base, "nested"), { recursive: true });
    symlinkSync(join(actual_base, "nested"), join(root, "link"), "dir");
    config({
      worktrees: { base_path: "../link/../trees", folder_template: "new" },
      worktree_post_commands: ["touch configured-post"],
    });
    if (native_failure) gitHook("post-checkout", "exit 37");

    const outcome = await run("branch", [...branchArgs, "--checkout=worktree"]);
    const payload = expectDocument("branch", outcome, { ok: !native_failure });
    expect(payload.result).toMatchObject({
      created: true,
      worktree_created: true,
      worktree_path: target,
    });
    expect(git(["branch", "--show-current"], target)).toBe(branchName);
    expect(existsSync(join(target, "configured-post"))).toBe(!native_failure);
    expect(existsSync(join(root, "trees"))).toBe(false);
  },
);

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
  expect(payload.handoff).toBeNull();
  expect(git(["branch", "--list", branchName])).toBe("");
  expect(git(["branch", "--show-current"])).toBe("main");
  expect(existsSync(worktree)).toBe(false);
});

describe("better-branch handoff", () => {
  const scopes = {
    initial_value: "avf",
    options: [{ value: "avf" }, { value: "iq" }, { value: "" }],
  };
  const branchFlags = [
    "--user=everduin",
    "--type=feat",
    "--ticket=CXP-123",
    "--scope=avf",
    "--description=count cases",
  ];
  const created = "everduin/feat/CXP-123-avf-count-cases";

  // Fill only what the handoff requires; never read the config.
  function commitFlags(handoff: Handoff, values: Record<string, string>) {
    return handoff.required.flatMap(({ flag }) => [flag, values[flag]]);
  }

  it("tells a fresh agent which better-commits flags the new branch needs", async () => {
    config({ commit_scope: scopes, commit_footer: { options: ["closes"] } });
    git(["add", configFile]);
    git(["commit", "--quiet", "-m", "Add config"]);
    const branched = expectDocument(
      "branch",
      await run("branch", branchFlags),
      { ok: true },
    );
    expect(branched.result).toMatchObject({ branch: created });
    const handoff = branched.handoff;
    assert(handoff);
    expect(handoff).toEqual({
      command: "better-commits",
      error: null,
      inferred: [
        { flag: "--type", value: "feat", choices: expect.any(Array) },
        { flag: "--scope", value: "avf", choices: ["avf", "iq"] },
        { flag: "--ticket", value: "CXP-123" },
      ],
      required: [{ flag: "--title", max_length: 54 }],
      optional: [{ flag: "--body" }, { flag: "--closes" }],
    });

    stageFile();
    const title = "count each job's test cases";
    const committed = expectDocument(
      "commit",
      await run("commit", commitFlags(handoff, { "--title": title })),
      { ok: true },
    );
    expect(committed.result).toMatchObject({
      message: `feat(avf): CXP-123 ${title}`,
      branch: created,
    });
  });

  it.skipIf(process.platform === "win32")(
    "reads a new worktree's committed config, not the caller's edits",
    async () => {
      config({ commit_scope: scopes });
      git(["add", configFile]);
      git(["commit", "--quiet", "-m", "Add config"]);
      // An uncommitted rule applies here, but not in a new worktree.
      config({ commit_scope: scopes, commit_body: { required: true } });
      const tree = join(root, "repo-CXP-123-count-cases");
      const added = expectDocument(
        "branch",
        await run("branch", [...branchFlags, "--checkout=worktree"]),
        { ok: true },
      );
      expect(added.result).toMatchObject({ worktree_path: tree });
      assert(added.handoff);
      expect(added.handoff.required).toEqual([
        { flag: "--title", max_length: 54 },
      ]);

      writeFileSync(join(tree, "change.txt"), "change\n");
      git(["add", "change.txt"], tree);
      const flags = commitFlags(added.handoff, { "--title": "in a worktree" });
      expect(
        expectDocument("commit", await run("commit", flags, tree), {
          ok: true,
        }).result,
      ).toMatchObject({ message: "feat(avf): CXP-123 in a worktree" });

      const switched = expectDocument(
        "branch",
        await run("branch", [
          "--type=fix",
          "--scope=iq",
          "--description=in place",
        ]),
        { ok: true },
      );
      assert(switched.handoff);
      expect(switched.handoff.required).toEqual([
        { flag: "--title", max_length: 63 },
        { flag: "--body" },
      ]);
      stageFile();
      const values = { "--title": "in place", "--body": "Required here." };
      expect(
        expectDocument(
          "commit",
          await run("commit", commitFlags(switched.handoff, values)),
          { ok: true },
        ).result,
      ).toMatchObject({ message: "fix(iq): in place\n\nRequired here." });
    },
  );

  it("reads the checkout that --git-dir and --work-tree target, not the caller's", async () => {
    config({ commit_scope: scopes });
    git(["add", configFile]);
    git(["commit", "--quiet", "-m", "Add config"]);
    const caller = join(root, "caller");
    mkdirSync(caller);
    initRepo(caller, "Caller commit");
    config({ commit_body: { required: true } }, caller);
    const options = ["--git-dir=../repo/.git", "--work-tree=../repo"];
    const branched = expectDocument(
      "branch",
      await run("branch", [...branchFlags, ...options], caller),
      { ok: true },
    );
    assert(branched.handoff);
    expect(branched.handoff.required).toEqual([
      { flag: "--title", max_length: 54 },
    ]);

    stageFile();
    const flags = commitFlags(branched.handoff, { "--title": "shared" });
    const committed = expectDocument(
      "commit",
      await run("commit", [...flags, ...options], caller),
      { ok: true },
    );
    expect(committed.result).toMatchObject({
      message: "feat(avf): CXP-123 shared",
      branch: created,
    });
    expect(git(["log", "-1", "--format=%s"], caller)).toBe("Caller commit");
  });

  it.skipIf(process.platform === "win32")(
    "keeps a created worktree and exit 0 when its handoff can't be read",
    async () => {
      writeFileSync(join(repo, configFile), "{");
      git(["add", configFile]);
      git(["commit", "--quiet", "-m", "Broken config"]);
      config({ commit_scope: scopes });
      const outcome = await run("branch", [
        ...branchFlags,
        "--checkout=worktree",
      ]);
      const payload = expectDocument("branch", outcome, { ok: true });
      expect(payload.result).toMatchObject({
        branch: created,
        created: true,
        worktree_created: true,
      });
      expect(payload.handoff).toEqual({
        command: "better-commits",
        error: expect.stringMatching(/Invalid JSON\/JSONC config file/),
        inferred: [],
        required: [],
        optional: [],
      });
    },
  );
});
