import { beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { BranchState, Config } from "../valibot-state";
import { NOOP_PROMPT_CACHE } from "../utils";
import { BranchCheckoutPrompt } from "./branch-checkout.prompt";

const mocked = vi.hoisted(() => ({
  flags: {} as { checkout?: "branch" | "worktree" },
  select: vi.fn(),
}));

vi.mock("@clack/prompts", () => ({
  select: mocked.select,
  isCancel: () => false,
}));

vi.mock("../branch-args", () => ({
  branch_flags: {
    get branch_state() {
      return mocked.flags;
    },
  },
}));

async function preselected_value() {
  const config = parse(Config, { branch_action_default: "worktree" });
  const branch_state = parse(BranchState, mocked.flags);
  await new BranchCheckoutPrompt(config, branch_state, NOOP_PROMPT_CACHE).run();
  return mocked.select.mock.calls[0][0].initialValue;
}

describe("BranchCheckoutPrompt", () => {
  beforeEach(() => {
    mocked.flags = {};
    mocked.select.mockReset();
    mocked.select.mockResolvedValue("branch");
  });

  it("preselects branch_action_default when --checkout is omitted", async () => {
    expect(await preselected_value()).toBe("worktree");
  });

  it("prefers --checkout over branch_action_default", async () => {
    mocked.flags = { checkout: "branch" };
    expect(await preselected_value()).toBe("branch");
  });
});
