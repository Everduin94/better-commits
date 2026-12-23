import { join } from "node:path";
import { Effect } from "effect";
import { parse } from "valibot";
import { beforeEach, describe, expect, it } from "vitest";
import { parse_runtime_flags } from "../args";
import type { RepoContext } from "../model";
import {
  fake_services,
  git_output,
  repo,
  scripting,
} from "../test/fake-services";
import type { Handoff, HandoffField } from "../utils/handoff";
import { build_branch_payload, type BranchResult } from "../utils/json-payload";
import { Config } from "../valibot-state";
import { run_commit } from "./commit";
import { discover_commit_handoff } from "./commit-handoff";

const home = "/home/test";
const worktree = "/trees/repo-filters";
const options = ["--git-dir=/caller/../repo/.git", "--work-tree=/repo"];
let fake: ReturnType<typeof fake_services>;
let branch: string;
let configs: Record<string, string>;

beforeEach(() => {
  fake = fake_services();
  branch = "everduin/feat/CXP-12-avf-filters";
  configs = {};
  fake.files.exists.mockImplementation((path) =>
    Effect.succeed(Object.hasOwn(configs, path)),
  );
  fake.files.read_text.mockImplementation((path) =>
    Effect.succeed(configs[path] ?? ""),
  );
  fake.git.mockImplementation((context, args) => {
    if (args[0] === "rev-parse")
      return Effect.succeed(git_output(0, `${context.cwd}\n`));
    if (args.includes("--show-current"))
      return Effect.succeed(git_output(0, `${branch}\n`));
    if (args[0] === "diff") return Effect.succeed(git_output(1));
    if (args[0] === "show")
      return Effect.succeed(git_output(0, `${"b".repeat(40)}\0message\n`));
    return Effect.succeed(git_output(0));
  });
});

function discover(
  result: Partial<BranchResult>,
  context: RepoContext = repo,
): Promise<Handoff> {
  const payload = build_branch_payload({
    version: "1.2.3",
    dry_run: false,
    result: { branch, ...result },
  });
  return fake.run(discover_commit_handoff(payload, context, home));
}

describe("discover_commit_handoff", () => {
  it("reads a new worktree's own branch and config, without the caller's Git options", async () => {
    configs[join(worktree, ".better-commits.json")] = JSON.stringify({
      commit_scope: {
        initial_value: "avf",
        options: [{ value: "avf" }, { value: "iq" }, { value: "" }],
      },
      commit_body: { required: true },
      commit_footer: { options: ["closes"] },
    });
    const handoff = await discover(
      { checkout: "worktree", worktree_path: worktree },
      { ...repo, git_options: options },
    );
    const context = { cwd: worktree, git_options: [], local_only: true };
    expect(fake.git.mock.calls).toEqual([
      [context, ["rev-parse", "--show-toplevel"]],
      [context, ["branch", "--show-current"]],
    ]);
    expect(handoff).toEqual({
      command: "better-commits",
      error: null,
      inferred: [
        {
          flag: "--type",
          value: "feat",
          choices: [
            "feat",
            "fix",
            "docs",
            "refactor",
            "perf",
            "test",
            "build",
            "ci",
            "chore",
          ],
        },
        { flag: "--scope", value: "avf", choices: ["avf", "iq"] },
        { flag: "--ticket", value: "CXP-12" },
      ],
      required: [{ flag: "--title", max_length: 55 }, { flag: "--body" }],
      optional: [{ flag: "--closes" }],
    });
    expect(fake.files.write_text).not.toHaveBeenCalled();
    expect(fake.cache.get).not.toHaveBeenCalled();
    expect(fake.hook).not.toHaveBeenCalled();
  });

  it("keeps the repo and its Git options for a branch checkout", async () => {
    branch = "main";
    const context = { ...repo, git_options: options };
    const handoff = await discover({ checkout: "branch" }, context);
    expect(fake.git).toHaveBeenCalledWith({ ...context, local_only: true }, [
      "branch",
      "--show-current",
    ]);
    expect(handoff).toMatchObject({
      inferred: [],
      required: [{ flag: "--title", max_length: 70 }],
      optional: [
        { flag: "--type" },
        { flag: "--scope", choices: ["app", "shared", "server", "tools"] },
        { flag: "--ticket" },
        { flag: "--body" },
        { flag: "--closes", requires: ["--ticket"] },
        { flag: "--trailer" },
        { flag: "--breaking-title" },
        { flag: "--breaking-body", requires: ["--breaking-title"] },
        { flag: "--deprecates-title" },
        { flag: "--deprecates-body", requires: ["--deprecates-title"] },
        { flag: "--custom-footer" },
      ],
    });
  });

  it.each([
    [
      "invalid config",
      () => (configs[join(repo.cwd, ".better-commits.json")] = "{"),
      /Invalid JSON\/JSONC config file/,
    ],
    [
      "missing checkout",
      () =>
        fake.git.mockReturnValue(
          Effect.succeed(git_output(128, "", "fatal: not a git repository")),
        ),
      /Could not find a Git worktree.*not a git repository/,
    ],
    [
      "defect",
      () => fake.git.mockReturnValue(Effect.die(new Error("Git adapter bug"))),
      /Git adapter bug/,
    ],
  ])("keeps a %s inside the handoff", async (_name, arrange, error) => {
    arrange();
    expect(await discover({ checkout: "branch" })).toEqual({
      command: "better-commits",
      error: expect.stringMatching(error),
      inferred: [],
      required: [],
      optional: [],
    });
  });
});

// Build argv from the handoff alone, like an agent that never reads config.
function argv(fields: HandoffField[], title?: number): string[] {
  return fields.flatMap(({ flag, choices, max_length }) => {
    if (flag === "--title") return [flag, "t".repeat(title ?? max_length ?? 0)];
    if (flag === "--closes") return [flag];
    return [flag, choices?.[0] ?? "value"];
  });
}

describe("the handoff matches better-commits --json validation", () => {
  it.each([
    ["defaults", {}, "feat/TAC-12-app-filters"],
    [
      "custom scope and required body",
      { commit_scope: { custom_scope: true }, commit_body: { required: true } },
      "fix/no-ticket",
    ],
    [
      "hashtag ticket outside a short title",
      {
        check_ticket: { prepend_hashtag: "Always", add_to_title: false },
        commit_title: { max_size: 20 },
      },
      "everduin/docs/42-readme",
    ],
    [
      "prompts turned off",
      {
        commit_type: { enable: false },
        commit_scope: { enable: false },
        commit_body: { enable: false },
        commit_footer: { enable: false },
      },
      "chore/cleanup",
    ],
    [
      "some footers and no inference",
      {
        commit_footer: { options: ["closes", "breaking-change"] },
        check_ticket: { title_position: "before-colon", surround: "[]" },
      },
      "main",
    ],
  ])("%s", async (_name, settings, current) => {
    branch = current;
    configs[join(repo.cwd, ".better-commits.json")] = JSON.stringify(settings);
    const config = parse(Config, settings);
    const handoff = await discover({ checkout: "branch" });
    const commit = async (args: string[]) => {
      const flags = parse_runtime_flags(args).commit_state;
      const outcome = await fake.run(
        run_commit(config, flags, repo, scripting),
      );
      return outcome.error?.message ?? "ok";
    };
    const title = handoff.required[0].max_length ?? 0;
    expect(handoff.error).toBeNull();
    expect(await commit(argv(handoff.required))).toBe("ok");
    expect(await commit(argv(handoff.required, title + 1))).toMatch(
      /max width/,
    );
    for (const field of handoff.required) {
      const others = handoff.required.filter((other) => other !== field);
      expect(await commit(argv(others)), field.flag).toMatch(/Missing/);
    }
    // An added type, scope or ticket uses part of the title budget.
    const required = argv(handoff.required, 1);
    for (const field of handoff.optional) {
      const needed = handoff.optional.filter(({ flag }) =>
        field.requires?.includes(flag),
      );
      expect(await commit([...required, ...argv([field, ...needed])])).toBe(
        "ok",
      );
      if (field.requires)
        expect(await commit([...required, ...argv([field])])).toMatch(
          /requires/,
        );
    }
    for (const field of [...handoff.inferred, ...handoff.optional]) {
      if (field.flag !== "--type" && field.flag !== "--scope") continue;
      for (const choice of field.choices ?? [])
        expect(await commit([...required, field.flag, choice])).toBe("ok");
      expect(await commit([...required, field.flag, "unlisted"])).toEqual(
        field.choices ? expect.stringMatching(/Invalid/) : "ok",
      );
    }
  });
});
