import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { parse } from "valibot";
import { invocation_repo, optional_current_branch } from "../git";
import { CommandError } from "../services/commands";
import { fake_services, git_output, repo } from "../test/fake-services";
import { Config } from "../valibot-state";
import {
  infer_not_interactive,
  infer_scope_from_branch,
  infer_ticket_from_branch,
  infer_type_from_branch,
} from "./infer";

const no_hashtag = { append_hashtag: false, prepend_hashtag: "Never" } as const;
const types = [{ value: "feat" }, { value: "fix" }];

it('prepends hashtags for inferred tickets when prepend_hashtag is "Always"', () => {
  expect(
    infer_ticket_from_branch("feat/127-cli-bombshell-args", {
      ...no_hashtag,
      prepend_hashtag: "Always",
    }),
  ).toBe("#127");
});

it('returns plain inferred tickets when prepend_hashtag is "Never"', () => {
  expect(infer_ticket_from_branch("feat/ABC-123-add-parser", no_hashtag)).toBe(
    "ABC-123",
  );
});

it("infers commit types from a branch name", () => {
  expect(
    infer_type_from_branch("everduin94/feat/ABC-123-add-parser", types),
  ).toBe("feat");
});

describe("scope inference", () => {
  it("infers commit scopes after ticket from branch descriptions", () => {
    expect(
      infer_scope_from_branch("everduin94/feat/CXP-12345-avf-fix-filters", [
        { value: "app" },
        { value: "avf" },
      ]),
    ).toBe("avf");
  });

  it("falls back to standalone scope words elsewhere in the branch", () => {
    expect(
      infer_scope_from_branch("everduin94/feat/server/ABC-123-add-parser", [
        { value: "app" },
        { value: "server" },
      ]),
    ).toBe("server");
  });

  it("infers commit scopes separated by underscores", () => {
    expect(
      infer_scope_from_branch("feat/TICKET_app_desc", [
        { value: "app" },
        { value: "server" },
      ]),
    ).toBe("app");
  });

  it("does not infer scopes from partial branch words", () => {
    expect(
      infer_scope_from_branch("feat/application/ABC-123-add-parser", [
        { value: "app" },
        { value: "server" },
      ]),
    ).toBe("");
  });

  it("does not infer scopes from partial suffix matches before a slash", () => {
    expect(
      infer_scope_from_branch("feat/myapp/ABC-123-add-parser", [
        { value: "app" },
        { value: "server" },
      ]),
    ).toBe("");
  });

  it("handles scope values containing regex metacharacters", () => {
    expect(
      infer_scope_from_branch("feat/ui.v2/ABC-123-add-parser", [
        { value: "ui.v2" },
        { value: "server" },
      ]),
    ).toBe("ui.v2");
  });

  it("prefers longer scope matches", () => {
    expect(
      infer_scope_from_branch("feat/api-v2/ABC-123-add-parser", [
        { value: "api" },
        { value: "api-v2" },
      ]),
    ).toBe("api-v2");
  });
});

it("infers a bracketed ticket separated by an underscore", () => {
  expect(infer_ticket_from_branch("feat/ABC-[12]_add-parser", no_hashtag)).toBe(
    "ABC-[12]",
  );
});

it("infers a bracketed ticket at the start of the branch", () => {
  expect(infer_ticket_from_branch("ABC-[12]_add-parser", no_hashtag)).toBe(
    "ABC-[12]",
  );
});

it("reads the branch through the Git adapter with explicit cwd and literal options", async () => {
  const fake = fake_services();
  const context = invocation_repo("/tmp/caller/subdir", [
    "--git-dir=../../repo with spaces/.git",
    "--work-tree=../../repo with spaces",
  ]);
  fake.git.mockReturnValue(
    Effect.succeed(git_output(0, "feat/ABC-123-add-parser\n")),
  );
  const branch = await fake.run(optional_current_branch(context));
  expect(fake.git).toHaveBeenCalledExactlyOnceWith(
    {
      cwd: "/tmp/caller/subdir",
      git_options: [
        "--git-dir=/tmp/caller/subdir/../../repo with spaces/.git",
        "--work-tree=/tmp/caller/subdir/../../repo with spaces",
      ],
    },
    ["branch", "--show-current"],
  );
  expect(infer_type_from_branch(branch, types)).toBe("feat");
});

it("infers nothing when Git cannot report the current branch", async () => {
  const fake = fake_services();
  fake.git.mockReturnValue(
    Effect.fail(new CommandError({ message: "not a git repository" })),
  );
  expect(
    infer_type_from_branch(await fake.run(optional_current_branch(repo)), [
      { value: "feat" },
    ]),
  ).toBe("");
});

it("builds no-interactive inferred state using current config settings", () => {
  const config = parse(Config, { check_ticket: { prepend_hashtag: "Always" } });
  expect(
    infer_not_interactive(config, "feat/127-app-cli-bombshell-args"),
  ).toEqual({ ticket: "#127", type: "feat", scope: "app" });
});
