import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "vitest";
import { parse_branch_runtime_flags } from "./branch-args";
import { format_branch_help } from "./branch-help";
import { command_program } from "./cli/command";
import { Cancelled } from "./services/terminal";
import { fake_services, git_output } from "./test/fake-services";
import { build_branch_payload } from "./utils/json-payload";
import { run_branch } from "./workflows/branch";

const caller = "/caller/nested path";
const invocation = {
  cwd: Effect.succeed(caller),
  home: "/home",
  package_json: "/tool/package.json",
};
const repository = { cwd: "/repo", git_options: [] };
const command = {
  name: " better-branch ",
  help: format_branch_help,
  payload: build_branch_payload,
  run: run_branch,
};
let fake: ReturnType<typeof fake_services>;

beforeEach(() => {
  fake = fake_services();
  fake.files.exists.mockImplementation((path) =>
    Effect.succeed(path === "/repo/.better-commits.jsonc"),
  );
  fake.files.read_text.mockImplementation((path) =>
    Effect.succeed(
      path === invocation.package_json
        ? '{"version":"1.2.3"}'
        : '{"branch_version":{"enable":true}}',
    ),
  );
  fake.git.mockImplementation((_repo, args) => {
    if (args[0] === "rev-parse")
      return Effect.succeed(git_output(0, "/repo\n"));
    if (args[0] === "check-ref-format")
      return Effect.succeed(git_output(0, args[2] + "\n"));
    if (args[0] === "show-ref") return Effect.succeed(git_output(1));
    return Effect.succeed(git_output(0, "feat/TAC-123-app\n"));
  });
});

function run(...args: string[]) {
  const flags = parse_branch_runtime_flags(args);
  return fake.run(
    command_program(invocation, flags, flags.branch_state, command),
  );
}

function expect_no_prompt() {
  expect(fake.terminal.select).not.toHaveBeenCalled();
  expect(fake.terminal.text).not.toHaveBeenCalled();
}

describe("better-branch entry", () => {
  it("finds the root, then runs checkout from there without changing parent cwd", async () => {
    const cwd = process.cwd();
    await run("--description=simulated");
    expect(fake.git).toHaveBeenNthCalledWith(
      1,
      { cwd: caller, git_options: [] },
      ["rev-parse", "--show-toplevel"],
    );
    expect(fake.git).toHaveBeenLastCalledWith(
      repository,
      expect.arrayContaining(["checkout"]),
      "terminal",
    );
    expect(process.cwd()).toBe(cwd);
  });

  it("prints the version and skips setup and prompts", async () => {
    expect(await run("--version")).toEqual({ exit_code: 0 });
    expect(fake.terminal.log).toHaveBeenCalledWith(
      "step",
      "Better Commits v1.2.3",
    );
    expect(fake.git).not.toHaveBeenCalled();
    expect_no_prompt();
  });

  it("returns repository help text and skips prompts", async () => {
    const reply = await run("--help");
    expect(reply.exit_code).toBe(0);
    expect(reply.stdout).toContain("repository");
    expect(reply.stdout).toContain("better-branch");
    expect_no_prompt();
  });

  it("runs all the enabled branch prompts in order before checkout", async () => {
    await run();
    expect(
      fake.terminal.select.mock.calls.map(([options]) => options.message),
    ).toEqual([
      "Checkout a branch or create a worktree?",
      "Select a branch type",
      "Select a branch scope",
    ]);
    expect(
      fake.terminal.text.mock.calls.map(([options]) => options.message),
    ).toEqual([
      expect.stringContaining("Type your git username"),
      expect.stringContaining("Type ticket / issue number"),
      expect.stringContaining("Type version number"),
      "Type a short description",
    ]);
    expect(fake.terminal.text.mock.invocationCallOrder[1]).toBeLessThan(
      fake.terminal.select.mock.invocationCallOrder[2],
    );
    const terminal_orders = [
      ...fake.terminal.select.mock.invocationCallOrder,
      ...fake.terminal.text.mock.invocationCallOrder,
    ];
    expect(Math.max(...terminal_orders)).toBeLessThan(
      fake.git.mock.invocationCallOrder.at(-1)!,
    );
    expect(fake.git).toHaveBeenLastCalledWith(
      repository,
      expect.arrayContaining(["checkout"]),
      "terminal",
    );
  });

  it("goes straight to checkout without prompting in non-interactive mode", async () => {
    await run("--no-interactive", "--description=safe-branch");
    expect_no_prompt();
    expect(fake.git).toHaveBeenLastCalledWith(
      repository,
      ["checkout", "-b", "safe-branch"],
      "terminal",
    );
  });

  it("fails non-interactive validation before checkout", async () => {
    expect(await run("--no-interactive")).toEqual({ exit_code: 1 });
    expect(fake.terminal.log).toHaveBeenCalledWith(
      "error",
      expect.stringContaining("Invalid branch input"),
    );
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(
      { cwd: caller, git_options: [] },
      ["rev-parse", "--show-toplevel"],
    );
    expect_no_prompt();
  });

  it("settles a Clack cancellation without touching checkout or hooks", async () => {
    fake.terminal.select.mockReturnValue(Effect.fail(new Cancelled()));
    expect(await run()).toEqual({ exit_code: 0 });
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(
      { cwd: caller, git_options: [] },
      ["rev-parse", "--show-toplevel"],
    );
    expect(fake.hook).not.toHaveBeenCalled();
  });
});
