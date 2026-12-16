import { Effect, Layer } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { parse } from "valibot";
import { Commands } from "../services/commands";
import { Cancelled, Terminal } from "../services/terminal";
import { fake_services, git_output, repo } from "../test/fake-services";
import { Config } from "../valibot-state";
import { prompt_commit_status } from "./commit-status.prompt";

const mocked = vi.hoisted(() => ({
  autocomplete: vi.fn(),
  multiselect: vi.fn(),
  step: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@clack/prompts", () => ({
  log: { step: mocked.step, success: mocked.success, error: mocked.error },
  multiselect: mocked.multiselect,
  isCancel: (value: unknown) => typeof value === "symbol",
}));
vi.mock("./autocomplete-multiselect", () => ({
  autocompleteMultiselect: mocked.autocomplete,
}));

let fake: ReturnType<typeof fake_services>;
beforeEach(() => {
  vi.resetAllMocks();
  mocked.autocomplete.mockResolvedValue(["pending.txt"]);
  mocked.multiselect.mockResolvedValue(["pending.txt"]);
  fake = fake_services();
  fake.git.mockImplementation((_repo, args) => {
    if (args[0] === "status")
      return Effect.succeed(
        git_output(0, "M  staged.txt\0?? pending.txt\0?? weird\npath\0"),
      );
    return Effect.succeed(git_output(args[0] === "diff" ? 1 : 0));
  });
});

function run(autocomplete: boolean) {
  const config = parse(Config, { check_status_autocomplete: autocomplete });
  const layer = Layer.mergeAll(
    Layer.succeed(Commands, { git: fake.git, hook: fake.hook }),
    Terminal.layer,
  );
  return Effect.runPromise(
    prompt_commit_status(config, repo).pipe(Effect.provide(layer)),
  );
}

it.each([true, false])(
  "routes Git status and the staging prompt to stderr (autocomplete: %s)",
  async (autocomplete) => {
    await run(autocomplete);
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
    expect(active).toHaveBeenCalledWith(
      expect.objectContaining({
        ...stderr,
        options: expect.arrayContaining([
          { value: "weird\npath", label: '"weird\\npath"' },
        ]),
      }),
    );
    expect(inactive).not.toHaveBeenCalled();
    expect(fake.git).toHaveBeenNthCalledWith(2, repo, [
      "--literal-pathspecs",
      "add",
      "--",
      "pending.txt",
    ]);
    expect(fake.git).toHaveBeenNthCalledWith(3, repo, [
      "diff",
      "--cached",
      "--quiet",
      "--ignore-submodules=none",
    ]);
    expect(fake.git).toHaveBeenCalledTimes(3);
  },
);

it("stops the workflow if requested staging fails, even with a pre-staged file", async () => {
  fake.git.mockImplementationOnce(() =>
    Effect.succeed(git_output(0, "M  staged.txt\0?? pending.txt\0")),
  );
  fake.git.mockReturnValueOnce(Effect.succeed(git_output(128)));
  await expect(run(false)).rejects.toThrow(
    "Failed to stage changes: Git exited with status 128",
  );
  expect(fake.git).toHaveBeenCalledTimes(2);
  expect(fake.git.mock.calls[1][1]).toEqual([
    "--literal-pathspecs",
    "add",
    "--",
    "pending.txt",
  ]);
});

it("turns a Clack cancellation into a typed failure before staging", async () => {
  mocked.multiselect.mockResolvedValue(Symbol("clack cancelled"));
  await expect(run(false)).rejects.toBeInstanceOf(Cancelled);
  expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
    "status",
    "--porcelain=v1",
    "-z",
  ]);
});
