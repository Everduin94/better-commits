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

  // Parse the home config first even when a repo config is present: three
  // preference fields can still come from home, and an invalid file isn't ignored.
  const home_path = yield* find_config(home);
  const global = home_path ? yield* load_config(home_path) : null;
  const repo = yield* locate_repo(invocation_repo);
  const repo_path = yield* find_config(repo.cwd);

  if (repo_path) {
    yield* terminal.log("step", "Reading from Repository Config");
    const local = yield* load_config(repo_path);
    return {
      config: global ? merge_config(local, global) : local,
      config_source: "repository",
      repo,
    } satisfies LoadedSetup;
  }
  if (global) {
    yield* terminal.log("step", "Reading from Global Config");
    return {
      config: global,
      config_source: "global",
      repo,
    } satisfies LoadedSetup;
  }

  const config = parse(Config, {});
  if (create_config) {
    yield* terminal.log(
      "step",
      `Config not found. Generating default ${CONFIG_FILE_NAME} at $HOME`,
    );
    yield* files.write_text(
      join(home, CONFIG_FILE_NAME),
      DEFAULT_CONFIG_TEMPLATE,
    );
  }
  return { config, config_source: "none", repo } satisfies LoadedSetup;
});

export const find_config = Effect.fnUntraced(function* (base_path: string) {
  const files = yield* Files;
  for (const name of CONFIG_FILE_NAMES) {
    const path = join(base_path, name);
    if (yield* files.exists(path)) return path;
  }
  return null;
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
  };
}
