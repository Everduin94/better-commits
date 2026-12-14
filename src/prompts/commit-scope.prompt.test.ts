import { beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { CommitState, Config } from "../valibot-state";

const mocked = vi.hoisted(() => ({
  select: vi.fn(),
  autocomplete: vi.fn(),
  text: vi.fn(),
  isCancel: vi.fn(),
  get_value_from_cache: vi.fn(),
  set_value_cache: vi.fn(),
  infer_scope_from_git: vi.fn(),
}));

vi.mock("@clack/prompts", () => ({
  select: mocked.select,
  autocomplete: mocked.autocomplete,
  text: mocked.text,
  isCancel: mocked.isCancel,
}));

vi.mock("../args", () => ({
  flags: {
    git_args: "",
  },
}));

vi.mock("../utils", () => ({
  get_value_from_cache: mocked.get_value_from_cache,
  set_value_cache: mocked.set_value_cache,
}));

vi.mock("../utils/infer", () => ({
  infer_scope_from_git: mocked.infer_scope_from_git,
}));

vi.mock("picocolors", () => ({
  default: {
    dim: (value: string) => value,
  },
}));

async function make_prompt(
  config_overrides: Record<string, unknown> = {},
  scope = "",
) {
  const { CommitScopePrompt } = await import("./commit-scope.prompt");
  const config = parse(Config, { commit_scope: config_overrides });
  const commit_state = parse(CommitState, { scope });

  return {
    prompt: new CommitScopePrompt(config, commit_state, {} as never),
    commit_state,
  };
}

describe("CommitScopePrompt", () => {
  beforeEach(() => {
    mocked.select.mockReset();
    mocked.autocomplete.mockReset();
    mocked.text.mockReset();
    mocked.isCancel.mockReset();
    mocked.isCancel.mockReturnValue(false);
    mocked.get_value_from_cache.mockReset();
    mocked.get_value_from_cache.mockReturnValue("");
    mocked.set_value_cache.mockReset();
    mocked.infer_scope_from_git.mockReset();
    mocked.infer_scope_from_git.mockReturnValue("");
  });

  it("does nothing when scopes are disabled", async () => {
    const { prompt } = await make_prompt({ enable: false });

    await prompt.run();

    expect(mocked.autocomplete).not.toHaveBeenCalled();
    expect(mocked.set_value_cache).not.toHaveBeenCalled();
  });

  it("starts from the cached scope when one was used last time", async () => {
    mocked.get_value_from_cache.mockReturnValue("util");
    mocked.autocomplete.mockResolvedValue("util");
    const { prompt } = await make_prompt();

    await prompt.run();

    expect(mocked.autocomplete).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Commit scope · restored from cache",
        initialValue: "util",
      }),
    );
    expect(mocked.set_value_cache).toHaveBeenCalledWith(
      expect.anything(),
      "commit_scope",
      "util",
    );
  });

  it("starts from the scope inferred from the branch", async () => {
    mocked.infer_scope_from_git.mockReturnValue("cli");
    mocked.autocomplete.mockResolvedValue("cli");
    const { prompt } = await make_prompt();

    await prompt.run();

    expect(mocked.autocomplete).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Commit scope · inferred from branch",
        initialValue: "cli",
      }),
    );
  });

  it("falls back to the configured initial value", async () => {
    mocked.autocomplete.mockResolvedValue("commit");
    const { prompt } = await make_prompt();

    await prompt.run();

    expect(mocked.autocomplete).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Select a commit scope",
        initialValue: "app",
        maxItems: 20,
      }),
    );
  });

  it("uses a plain select when autocomplete is off", async () => {
    mocked.select.mockResolvedValue("app");
    const { prompt } = await make_prompt({ autocomplete: false });

    await prompt.run();

    expect(mocked.autocomplete).not.toHaveBeenCalled();
    expect(mocked.select).toHaveBeenCalledTimes(1);
  });

  it("exits when the prompt is cancelled", async () => {
    mocked.isCancel.mockReturnValue(true);
    mocked.autocomplete.mockResolvedValue("app");
    const exit = vi.spyOn(process, "exit").mockImplementation((code): never => {
      throw new Error(`exit ${code}`);
    });
    const { prompt } = await make_prompt();

    await expect(prompt.run()).rejects.toThrow("exit 0");

    expect(exit).toHaveBeenCalledWith(0);
    expect(mocked.set_value_cache).not.toHaveBeenCalled();
    exit.mockRestore();
  });

  it("asks for a custom scope and stores the answer", async () => {
    mocked.autocomplete.mockResolvedValue("custom");
    mocked.text.mockResolvedValue("my-scope");
    const { prompt, commit_state } = await make_prompt({ custom_scope: true });

    await prompt.run();

    expect(mocked.text).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Write a custom scope" }),
    );
    expect(commit_state.scope).toBe("my-scope");
  });

  it("keeps the custom sentinel when custom scopes are disabled", async () => {
    mocked.autocomplete.mockResolvedValue("custom");
    const { prompt, commit_state } = await make_prompt({ custom_scope: false });

    await prompt.run();

    expect(mocked.text).not.toHaveBeenCalled();
    expect(commit_state.scope).toBe("custom");
  });

  it("exits when the custom scope prompt is cancelled", async () => {
    mocked.autocomplete.mockResolvedValue("custom");
    mocked.text.mockResolvedValue("ignored");
    mocked.isCancel.mockImplementation((value) => value === "ignored");
    const exit = vi.spyOn(process, "exit").mockImplementation((code): never => {
      throw new Error(`exit ${code}`);
    });
    const { prompt, commit_state } = await make_prompt({ custom_scope: true });

    await expect(prompt.run()).rejects.toThrow("exit 0");

    expect(exit).toHaveBeenCalledWith(0);
    expect(commit_state.scope).toBe("");
    exit.mockRestore();
  });
});
