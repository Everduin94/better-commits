import { stripVTControlCharacters } from "node:util";
import { Effect } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { Cancelled } from "../services/terminal";
import { fake_services } from "../test/fake-services";
import { CommitState, Config } from "../valibot-state";
import { prompt_commit_scope } from "./commit-scope.prompt";

let fake: ReturnType<typeof fake_services>;
const branch = vi.fn(() => "");
beforeEach(() => {
  fake = fake_services();
  branch.mockReset();
  branch.mockReturnValue("");
});

function make_prompt(overrides: Record<string, unknown> = {}) {
  const state = parse(CommitState, {});
  const config = parse(Config, {
    commit_scope: {
      options: [{ value: "app" }, { value: "util" }, { value: "cli" }],
      ...overrides,
    },
  });
  return {
    program: prompt_commit_scope(config, state, Effect.sync(branch)),
    state,
  };
}

describe("prompt_commit_scope", () => {
  it("does nothing when scopes are disabled", async () => {
    await fake.run(make_prompt({ enable: false }).program);
    expect(fake.terminal.select).not.toHaveBeenCalled();
    expect(fake.cache.set).not.toHaveBeenCalled();
    expect(branch).not.toHaveBeenCalled();
  });

  it("starts from the cached scope when one was used last time", async () => {
    fake.cache.get.mockReturnValue(Effect.succeed("util"));
    await fake.run(make_prompt().program);
    expect(fake.terminal.select).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ initialValue: "util" }),
      true,
    );
    expect(
      stripVTControlCharacters(fake.terminal.select.mock.calls[0][0].message),
    ).toBe("Commit scope · restored from cache");
    expect(fake.cache.set).toHaveBeenCalledWith("commit_scope", "util");
    expect(branch).not.toHaveBeenCalled();
  });

  it("starts from the scope inferred from the branch", async () => {
    branch.mockReturnValue("feat/TAC-123-cli-add-parser");
    await fake.run(make_prompt().program);
    expect(fake.terminal.select).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ initialValue: "cli" }),
      true,
    );
    expect(
      stripVTControlCharacters(fake.terminal.select.mock.calls[0][0].message),
    ).toBe("Commit scope · inferred from branch");
  });

  it("falls back to the configured initial value", async () => {
    await fake.run(make_prompt().program);
    expect(fake.terminal.select).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Select a commit scope",
        initialValue: "app",
        maxItems: 20,
      }),
      true,
    );
  });

  it("uses a plain select when autocomplete is off", async () => {
    await fake.run(make_prompt({ autocomplete: false }).program);
    expect(fake.terminal.select).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      false,
    );
  });

  it("stops when the prompt is cancelled", async () => {
    fake.terminal.select.mockReturnValue(Effect.fail(new Cancelled()));
    await expect(fake.run(make_prompt().program)).rejects.toBeInstanceOf(
      Cancelled,
    );
    expect(fake.cache.set).not.toHaveBeenCalled();
  });

  it("asks for a custom scope and stores the answer", async () => {
    fake.terminal.select.mockReturnValue(Effect.succeed("custom"));
    fake.terminal.text.mockReturnValue(Effect.succeed("my-scope"));
    const { program, state } = make_prompt({ custom_scope: true });
    await fake.run(program);
    expect(fake.terminal.text).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Write a custom scope" }),
    );
    expect(state.scope).toBe("my-scope");
  });

  it("keeps the custom sentinel when custom scopes are disabled", async () => {
    fake.terminal.select.mockReturnValue(Effect.succeed("custom"));
    const { program, state } = make_prompt({
      custom_scope: false,
      options: [{ value: "app" }, { value: "custom" }],
    });
    await fake.run(program);
    expect(fake.terminal.text).not.toHaveBeenCalled();
    expect(state.scope).toBe("custom");
  });

  it("stops when the custom scope prompt is cancelled", async () => {
    fake.terminal.select.mockReturnValue(Effect.succeed("custom"));
    fake.terminal.text.mockReturnValue(Effect.fail(new Cancelled()));
    const { program, state } = make_prompt({ custom_scope: true });
    await expect(fake.run(program)).rejects.toBeInstanceOf(Cancelled);
    expect(state.scope).toBe("");
  });
});
