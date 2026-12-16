import { join } from "node:path";
import { Effect } from "effect";
import { beforeEach, describe, expect, it } from "vitest";
import { parse_branch_runtime_flags } from "../branch-args";
import { format_branch_help } from "../branch-help";
import { command_program } from "../cli/command";
import { DEFAULT_CONFIG_TEMPLATE } from "../default-config-template";
import { FileError } from "../services/files";
import { fake_services, git_output, repo } from "../test/fake-services";
import { build_branch_payload } from "../utils/json-payload";
import { run_branch } from "./branch";
import { CONFIG_FILE_NAME, ConfigError, load_setup } from "./setup";

const home = "/home/test";
const invocation = {
  cwd: Effect.succeed(repo.cwd),
  home,
  package_json: "/tool/package.json",
};
const command = {
  name: " better-branch ",
  help: format_branch_help,
  payload: build_branch_payload,
  run: run_branch,
};
const global_json = { cache_last_value: false, overrides: {} };
let fake: ReturnType<typeof fake_services>;

beforeEach(() => {
  fake = fake_services();
  fake.git.mockReturnValue(Effect.succeed(git_output(0, `${repo.cwd}\n`)));
});

function config_files(contents: Record<string, string>) {
  fake.files.exists.mockImplementation((path) =>
    Effect.succeed(Object.hasOwn(contents, path)),
  );
  fake.files.read_text.mockImplementation((path) =>
    Effect.succeed(contents[path] ?? '{"version":"1.2.3"}'),
  );
}

function setup(create = true) {
  return fake.run(load_setup(command.name, repo, home, create));
}

describe("load_setup", () => {
  it("loads a plain JSON repository config", async () => {
    config_files({
      [join(home, ".better-commits.json")]: JSON.stringify(global_json),
      [join(repo.cwd, ".better-commits.json")]: '{"confirm_commit":false}',
    });
    const result = await setup();
    expect(result.config_source).toBe("repository");
    expect(result.config.confirm_commit).toBe(false);
  });

  it("loads BOM-prefixed JSONC with comments and trailing commas", async () => {
    config_files({
      [join(home, CONFIG_FILE_NAME)]: JSON.stringify(global_json),
      [join(repo.cwd, CONFIG_FILE_NAME)]: `\ufeff{
        // repository config
        "confirm_commit": false,
        "commit_body": { "required": true, },
      }`,
    });
    const result = await setup();
    expect(result.config_source).toBe("repository");
    expect(result.config.confirm_commit).toBe(false);
    expect(result.config.commit_body.required).toBe(true);
  });

  it("prefers .jsonc over .json when both exist", async () => {
    config_files({
      [join(home, CONFIG_FILE_NAME)]: JSON.stringify(global_json),
      [join(repo.cwd, CONFIG_FILE_NAME)]: '{"confirm_commit":false}',
      [join(repo.cwd, ".better-commits.json")]: '{"confirm_commit":true}',
    });
    expect((await setup()).config.confirm_commit).toBe(false);
    expect(fake.files.read_text).not.toHaveBeenCalledWith(
      join(repo.cwd, ".better-commits.json"),
    );
  });

  it("reports a dotted config error path before any repository lookup; keeps the human exit code", async () => {
    config_files({
      [join(home, CONFIG_FILE_NAME)]: '{"commit_scope":{"max_items":0}}',
    });
    await expect(setup()).rejects.toBeInstanceOf(ConfigError);
    await expect(setup()).rejects.toThrow(
      /Invalid Configuration.*commit_scope\.max_items/,
    );
    expect(fake.terminal.log).not.toHaveBeenCalledWith(
      "error",
      expect.any(String),
    );

    const flags = parse_branch_runtime_flags([]);
    const reply = await fake.run(
      command_program(invocation, flags, flags.branch_state, command),
    );
    expect(reply).toEqual({ exit_code: 0 });
    expect(fake.terminal.log).toHaveBeenCalledWith(
      "error",
      expect.stringContaining("commit_scope.max_items"),
    );
    expect(fake.git).not.toHaveBeenCalled();
    expect(fake.files.write_text).not.toHaveBeenCalled();
  });

  it("can load defaults for help without writing a config file", async () => {
    expect(await setup(false)).toMatchObject({ config_source: "none", repo });
    expect(fake.files.write_text).not.toHaveBeenCalled();
  });

  it("writes the JSONC template when no config exists", async () => {
    expect((await setup()).config_source).toBe("none");
    expect(fake.files.write_text).toHaveBeenCalledWith(
      join(home, CONFIG_FILE_NAME),
      DEFAULT_CONFIG_TEMPLATE,
    );
  });

  it("merges only the established global preferences", async () => {
    config_files({
      [join(home, CONFIG_FILE_NAME)]: JSON.stringify({
        confirm_with_editor: true,
        cache_last_value: false,
        overrides: { shell: "/global/sh" },
        confirm_commit: true,
      }),
      [join(repo.cwd, CONFIG_FILE_NAME)]: JSON.stringify({
        confirm_with_editor: false,
        cache_last_value: true,
        overrides: { shell: "/repo/sh" },
        confirm_commit: false,
      }),
    });
    expect((await setup()).config).toMatchObject({
      confirm_with_editor: true,
      cache_last_value: false,
      overrides: { shell: "/global/sh" },
      confirm_commit: false,
    });
  });

  it("reports failed first-run config creation before any mutating command or prompt", async () => {
    const path = join(home, CONFIG_FILE_NAME);
    fake.files.write_text.mockReturnValue(
      Effect.fail(
        new FileError({ path, message: `Permission denied: ${path}` }),
      ),
    );
    const flags = parse_branch_runtime_flags([
      "--json",
      "--description=do-not-create",
    ]);
    const reply = await fake.run(
      command_program(invocation, flags, flags.branch_state, command),
    );
    expect(reply).toMatchObject({
      exit_code: 1,
      stdout: {
        ok: false,
        error: expect.stringContaining(path),
        state: null,
        result: null,
      },
    });
    expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
      "rev-parse",
      "--show-toplevel",
    ]);
    expect(fake.hook).not.toHaveBeenCalled();
    expect(fake.terminal.select).not.toHaveBeenCalled();
  });
});
