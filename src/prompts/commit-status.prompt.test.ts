import { beforeEach, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { CommitState, Config } from "../valibot-state";
import { CommitStatusPrompt } from "./commit-status.prompt";

const mocked = vi.hoisted(() => ({
  autocomplete: vi.fn(),
  multiselect: vi.fn(),
  step: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  add: vi.fn(),
  ensure_staged: vi.fn(),
}));

vi.mock("@clack/prompts", () => ({
  log: { step: mocked.step, success: mocked.success, error: mocked.error },
  multiselect: mocked.multiselect,
  isCancel: () => false,
}));
vi.mock("./autocomplete-multiselect", () => ({
  autocompleteMultiselect: mocked.autocomplete,
}));
vi.mock("../git", () => ({
  git_status: () => ({ index: ["staged.txt"], work_tree: ["pending.txt"] }),
  git_add: mocked.add,
  ensure_staged_changes: mocked.ensure_staged,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocked.autocomplete.mockResolvedValue(["pending.txt"]);
  mocked.multiselect.mockResolvedValue(["pending.txt"]);
});

it.each([true, false])(
  "routes Git status and the staging prompt to stderr (autocomplete: %s)",
  async (autocomplete) => {
    const config = parse(Config, { check_status_autocomplete: autocomplete });
    await new CommitStatusPrompt(config, parse(CommitState, {}), {
      get: vi.fn(),
      set: vi.fn(),
      clear: vi.fn(),
    }).run();

    const stderr = { output: process.stderr };
    expect(mocked.step).toHaveBeenCalledWith(
      expect.stringContaining("Checking Git Status"),
      stderr,
    );
    expect(mocked.success).toHaveBeenCalledWith(
      expect.stringContaining("staged.txt"),
      stderr,
    );
    expect(mocked.error).toHaveBeenCalledWith(
      expect.stringContaining("pending.txt"),
      stderr,
    );
    const [active, inactive] = autocomplete
      ? [mocked.autocomplete, mocked.multiselect]
      : [mocked.multiselect, mocked.autocomplete];
    expect(active).toHaveBeenCalledWith(expect.objectContaining(stderr));
    expect(inactive).not.toHaveBeenCalled();
    expect(mocked.add).toHaveBeenCalledWith(["pending.txt"]);
    expect(mocked.ensure_staged).toHaveBeenCalledOnce();
  },
);
