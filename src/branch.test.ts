import { beforeEach, describe, expect, it, vi } from "vitest";
import * as v from "valibot";
import { parse } from "valibot";
import { Config } from "./valibot-state";

/** log.ts hands clack stderr, so every human line carries it. */
const STDERR = { output: process.stderr };

const mocked = vi.hoisted(() => ({
  chdir: vi.fn(),
  step: vi.fn(),
  error: vi.fn(),
  print_help_text: vi.fn(),
  create_strict_branch_state: vi.fn(),
  run: vi.fn(),
}));

vi.mock("process", async () => {
  const actual = await vi.importActual<typeof import("process")>("process");
  return { ...actual, chdir: mocked.chdir };
});

vi.mock("@clack/prompts", () => ({
  log: {
    step: mocked.step,
    error: mocked.error,
  },
}));

vi.mock("./utils", () => ({
  load_setup: () => ({
    config: parse(Config, {}),
    config_source: "repository",
  }),
  get_git_root: () => "/repo",
  get_package_version: () => "1.2.3",
  NOOP_PROMPT_CACHE: {},
}));

vi.mock("./prompt-cache", () => ({
  FilePromptCache: class {},
}));

vi.mock("./branch-args", () => ({
  branch_flags: {
    git_options: [],
    branch_state: {},
    version: false,
    help: false,
    interactive: true,
  },
}));

vi.mock("./branch-help", () => ({
  print_help_text: mocked.print_help_text,
}));

vi.mock("./utils/no-interactive-validation", () => ({
  create_strict_branch_state: mocked.create_strict_branch_state,
}));

class FakePrompt {
  constructor() {
    this.run = mocked.run;
  }

  readonly run: () => Promise<void>;
}

vi.mock("./prompts/branch-checkout.prompt", () => ({
  BranchCheckoutPrompt: FakePrompt,
}));
vi.mock("./prompts/branch-user.prompt", () => ({
  BranchUserPrompt: FakePrompt,
}));
vi.mock("./prompts/branch-type.prompt", () => ({
  BranchTypePrompt: FakePrompt,
}));
vi.mock("./prompts/branch-ticket.prompt", () => ({
  BranchTicketPrompt: FakePrompt,
}));
vi.mock("./prompts/branch-scope.prompt", () => ({
  BranchScopePrompt: FakePrompt,
}));
vi.mock("./prompts/branch-version.prompt", () => ({
  BranchVersionPrompt: FakePrompt,
}));
vi.mock("./prompts/branch-description.prompt", () => ({
  BranchDescriptionPrompt: FakePrompt,
}));
vi.mock("./prompts/branch-confirm.prompt", () => ({
  BranchConfirmPrompt: FakePrompt,
}));

type BranchFlags = {
  git_options: string[];
  branch_state: Record<string, string>;
  version: boolean;
  help: boolean;
  interactive: boolean;
};

const { branch_flags } = await import("./branch-args");
const flags = branch_flags as unknown as BranchFlags;

/** `branch.ts` calls `main()` without awaiting it, so an exit surfaces as a rejection. */
async function run_branch_script_until_exit(expected: string): Promise<void> {
  const rejection = new Promise<Error>((resolve) => {
    process.once("unhandledRejection", (reason) => resolve(reason as Error));
  });
  const exit = vi.spyOn(process, "exit").mockImplementation((code): never => {
    throw new Error(`exit ${code}`);
  });

  try {
    await import("./branch");
    await expect(rejection).resolves.toEqual(new Error(expected));
  } finally {
    exit.mockRestore();
  }
}

async function run_branch_script(): Promise<void> {
  vi.resetModules();
  await import("./branch");
}

describe("better-branch entry", () => {
  beforeEach(() => {
    mocked.chdir.mockReset();
    mocked.step.mockReset();
    mocked.error.mockReset();
    mocked.print_help_text.mockReset();
    mocked.create_strict_branch_state.mockReset();
    mocked.create_strict_branch_state.mockReturnValue(
      v.optional(v.object({}), {}),
    );
    mocked.run.mockReset();
    mocked.run.mockResolvedValue(undefined);
    flags.version = false;
    flags.help = false;
    flags.interactive = true;
    flags.branch_state = {};
  });

  it("changes into the repository root before prompting", async () => {
    await run_branch_script();

    expect(mocked.chdir).toHaveBeenCalledWith("/repo");
  });

  it("prints the version and skips the prompts", async () => {
    flags.version = true;

    await run_branch_script();

    expect(mocked.step).toHaveBeenCalledWith("Better Commits v1.2.3", STDERR);
    expect(mocked.run).not.toHaveBeenCalled();
  });

  it("prints the help text and skips the prompts", async () => {
    flags.help = true;

    await run_branch_script();

    expect(mocked.print_help_text).toHaveBeenCalledWith(
      expect.anything(),
      "repository",
    );
    expect(mocked.run).not.toHaveBeenCalled();
  });

  it("runs every branch prompt in interactive mode", async () => {
    await run_branch_script();

    expect(mocked.run).toHaveBeenCalledTimes(8);
  });

  it("runs only the confirm prompt when the flags are not interactive", async () => {
    flags.interactive = false;

    await run_branch_script();

    expect(mocked.run).toHaveBeenCalledTimes(1);
  });

  it("exits when non-interactive branch input fails validation", async () => {
    vi.resetModules();
    flags.interactive = false;
    mocked.create_strict_branch_state.mockReturnValue(
      v.object({ description: v.pipe(v.string(), v.minLength(1)) }),
    );

    await run_branch_script_until_exit("exit 1");

    expect(mocked.error).toHaveBeenCalledWith(
      expect.stringContaining("Invalid branch input"),
      STDERR,
    );
    expect(mocked.run).not.toHaveBeenCalled();
  });
});
