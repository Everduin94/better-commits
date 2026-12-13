import { beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { Config } from "./valibot-state";

const mocked = vi.hoisted(() => ({
  execFileSync: vi.fn(),
  log: vi.fn(),
}));

vi.mock("child_process", () => ({
  execFileSync: mocked.execFileSync,
}));

vi.mock("./branch-args", () => ({
  branch_flags: {
    git_options: [],
  },
}));

vi.mock("./utils", () => ({
  get_package_version: () => "1.2.3",
}));

vi.mock("picocolors", () => ({
  default: Object.fromEntries(
    ["green", "gray", "blue", "cyan", "magenta"].map((name) => [
      name,
      (value: string) => value,
    ]),
  ),
}));

describe("print_help_text", () => {
  beforeEach(() => {
    mocked.execFileSync.mockReset();
    mocked.log.mockReset();
    vi.spyOn(console, "log").mockImplementation(mocked.log);
  });

  it("prints the current branch with the inferred type, scope and ticket", async () => {
    const { print_help_text } = await import("./branch-help");
    const config = parse(Config, {});

    mocked.execFileSync.mockReturnValue(
      Buffer.from("everduin94/feat/ABC-123-app-parser\n"),
    );

    print_help_text(config, "repository");

    const output = String(mocked.log.mock.calls[0][0]);
    expect(output).toContain("better-branch v1.2.3");
    expect(output).toContain("everduin94/feat/ABC-123-app-parser");
    expect(output).toContain("feat");
    expect(output).toContain("ABC-123");
    expect(output).toContain("repository");
    expect(output).toContain("--dry-run");
  });

  it("falls back to a placeholder branch when git cannot report one", async () => {
    const { print_help_text } = await import("./branch-help");
    const config = parse(Config, {});

    mocked.execFileSync.mockImplementation(() => {
      throw new Error("not a git repository");
    });

    print_help_text(config, "none");

    const output = String(mocked.log.mock.calls[0][0]);
    expect(output).toContain("(none)");
    expect(output).toContain("Unknown");
    expect(output).toContain("none");
  });

  it("says inference is disabled when the config turns it off", async () => {
    const { print_help_text } = await import("./branch-help");
    const config = parse(Config, {
      check_ticket: { infer_ticket: false },
      commit_scope: { infer_scope_from_branch: false },
    });

    mocked.execFileSync.mockReturnValue(Buffer.from(""));

    print_help_text(config, "global");

    const output = String(mocked.log.mock.calls[0][0]);
    expect(output).toContain("Infer Disabled");
  });
});
