import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "vitest";
import { FileError } from "./services/files";
import { Cancelled } from "./services/terminal";
import { fake_services, git_output, repo } from "./test/fake-services";
import { init_config } from "./workflows/init";

let fake: ReturnType<typeof fake_services>;
const config = "/repo/.better-commits.jsonc";

beforeEach(() => {
  fake = fake_services();
  fake.git.mockReturnValue(Effect.succeed(git_output(0, "/repo\n")));
});

function existing(path = config) {
  fake.files.exists.mockImplementation((candidate) =>
    Effect.succeed(path === candidate),
  );
}

describe("init_config", () => {
  it("creates a new config in the resolved root when none exists", async () => {
    await fake.run(init_config(repo));
    expect(fake.terminal.confirm).not.toHaveBeenCalled();
    expect(fake.files.write_text).toHaveBeenCalledExactlyOnceWith(
      config,
      expect.any(String),
    );
  });

  it("asks before overwriting an existing config", async () => {
    existing();
    await fake.run(init_config(repo));
    expect(fake.terminal.confirm).toHaveBeenCalledOnce();
    expect(fake.files.write_text).toHaveBeenCalledExactlyOnceWith(
      config,
      expect.any(String),
    );
  });

  it("writes the canonical jsonc file when a legacy json config exists", async () => {
    existing("/repo/.better-commits.json");
    await fake.run(init_config(repo));
    expect(fake.terminal.confirm).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(".better-commits.json already exists"),
    );
    expect(fake.files.write_text).toHaveBeenCalledExactlyOnceWith(
      config,
      expect.any(String),
    );
  });

  it("does not overwrite when confirmation is declined", async () => {
    existing();
    fake.terminal.confirm.mockReturnValue(Effect.succeed(false));
    await fake.run(init_config(repo));
    expect(fake.terminal.confirm).toHaveBeenCalledOnce();
    expect(fake.files.write_text).not.toHaveBeenCalled();
    expect(fake.terminal.log).toHaveBeenCalledWith("outro", "Cancelled");
  });

  it("cancels without writing when the terminal cancels the prompt", async () => {
    existing();
    fake.terminal.confirm.mockReturnValue(Effect.fail(new Cancelled()));
    await fake.run(init_config(repo));
    expect(fake.files.write_text).not.toHaveBeenCalled();
    expect(fake.terminal.log).toHaveBeenCalledWith("outro", "Cancelled");
  });

  it("does not claim success after a write failure", async () => {
    fake.files.write_text.mockReturnValue(
      Effect.fail(
        new FileError({ path: config, message: "permission denied" }),
      ),
    );
    await expect(fake.run(init_config(repo))).rejects.toThrow(
      "permission denied",
    );
    expect(fake.terminal.log).not.toHaveBeenCalledWith(
      "success",
      expect.any(String),
    );
    expect(fake.terminal.log).not.toHaveBeenCalledWith(
      "outro",
      expect.any(String),
    );
  });
});
