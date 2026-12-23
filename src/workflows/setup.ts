import { join } from "node:path";
import { Effect, Schema } from "effect";
import { parse, safeParse } from "valibot";
import { DEFAULT_CONFIG_TEMPLATE } from "../default-config-template";
import { locate_repo } from "../git";
import type { ConfigData, ConfigSource, RepoContext } from "../model";
import { Files } from "../services/files";
import { Terminal } from "../services/terminal";
import { stripJsonComments } from "../utils/strip-json-comments";
import { Config } from "../valibot-state";

export const CONFIG_FILE_NAME = ".better-commits.jsonc";
const CONFIG_FILE_NAMES = [CONFIG_FILE_NAME, ".better-commits.json"];

type LoadedSetup = {
  config: ConfigData;
  config_source: ConfigSource;
  repo: RepoContext;
};

export class ConfigError extends Schema.TaggedError<
  ConfigError,
  { readonly brand: unique symbol }
>()("ConfigError", {
  message: Schema.String,
}) {}

export const load_setup = Effect.fnUntraced(function* (
  name: string,
  invocation_repo: RepoContext,
  home: string,
  create_config: boolean,
) {
  const terminal = yield* Terminal;
  const files = yield* Files;
  yield* terminal.banner(name);

  const setup = yield* read_setup(invocation_repo, home);
  if (setup.config_source === "repository")
    yield* terminal.log("step", "Reading from Repository Config");
  else if (setup.config_source === "global")
    yield* terminal.log("step", "Reading from Global Config");
  else if (create_config) {
    yield* terminal.log(
      "step",
      `Config not found. Generating default ${CONFIG_FILE_NAME} at $HOME`,
    );
    yield* files.write_text(
      join(home, CONFIG_FILE_NAME),
      DEFAULT_CONFIG_TEMPLATE,
    );
  }
  return setup;
});

export const read_setup = Effect.fnUntraced(function* (
  invocation_repo: RepoContext,
  home: string,
  require_worktree = false,
) {
  // Home preferences still apply when the repo has a config.
  const global = yield* read_config_at(home);
  const repo = yield* locate_repo(invocation_repo, require_worktree);
  const local = yield* read_config_at(repo.cwd);
  const config =
    local && global
      ? merge_config(local, global)
      : (local ?? global ?? parse(Config, {}));
  return {
    config,
    config_source: local ? "repository" : global ? "global" : "none",
    repo,
  } satisfies LoadedSetup;
});

export const find_config = Effect.fnUntraced(function* (base_path: string) {
  const files = yield* Files;
  for (const name of CONFIG_FILE_NAMES) {
    const path = join(base_path, name);
    if (yield* files.exists(path)) return path;
  }
  return null;
});

const read_config_at = Effect.fnUntraced(function* (directory: string) {
  const path = yield* find_config(directory);
  return path ? yield* load_config(path) : null;
});

const load_config = Effect.fnUntraced(function* (path: string) {
  const files = yield* Files;
  const text = yield* files
    .read_text(path)
    .pipe(Effect.mapError((error) => invalid_json(path, error.message)));
  const input: unknown = yield* Effect.try({
    try: () => {
      const jsonc = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
      return JSON.parse(stripJsonComments(jsonc, { trailingCommas: true }));
    },
    catch: (error) => invalid_json(path, String(error)),
  });
  const parsed = safeParse(Config, input);
  if (parsed.success) return parsed.output;
  const issue = parsed.issues[0];
  const field = (issue.path ?? [])
    .map(({ key }) => key)
    .filter(
      (key): key is string | number =>
        typeof key === "string" || typeof key === "number",
    )
    .join(".");
  const detail = field ? ` (${field})` : "";
  return yield* new ConfigError({
    message: `Invalid Configuration at ${path}${detail}: ${issue.message}`,
  });
});

function invalid_json(path: string, detail: string) {
  return new ConfigError({
    message: `Invalid JSON/JSONC config file at ${path}: ${detail}`,
  });
}

function merge_config(local: ConfigData, global: ConfigData): ConfigData {
  return {
    ...local,
    overrides: global.overrides.shell ? global.overrides : local.overrides,
    confirm_with_editor: global.confirm_with_editor,
    cache_last_value: global.cache_last_value,
    pull_request: {
      ...local.pull_request,
      draft: local.pull_request.draft ?? global.pull_request.draft,
    },
  };
}
