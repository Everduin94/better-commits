import { execFileSync, execSync } from "child_process";
import fs from "fs";
import { homedir } from "os";
import color from "picocolors";
import { InferOutput, ValiError, parse } from "valibot";
import { Config } from "./valibot-state";
import { V_BRANCH_ACTIONS } from "./valibot-consts";
import { flags } from "./args";
import {
  clear_screen,
  log_error,
  log_intro,
  log_step,
  log_warning,
} from "./log";
import { PromptCache } from "./prompt-cache";
import { DEFAULT_CONFIG_TEMPLATE } from "./default-config-template";
import { stripJsonComments } from "./utils/strip-json-comments";

const CONFIG_FILE_NAMES = [
  ".better-commits.jsonc",
  ".better-commits.json",
] as const;
export const CONFIG_FILE_NAME = CONFIG_FILE_NAMES[0];
export const COMMIT_FOOTER_OPTIONS = [
  {
    value: "closes",
    label: "closes <issue/ticket>",
    hint: "Attempts to infer ticket from branch",
  },
  {
    value: "trailer",
    label: "trailer",
    hint: "Appends trailer based on commit type",
  },
  {
    value: "breaking-change",
    label: "breaking change",
    hint: "Add breaking change",
  },
  { value: "deprecated", label: "deprecated", hint: "Add deprecated change" },
  { value: "custom", label: "custom", hint: "Add a custom footer" },
];
export const BRANCH_ACTION_OPTIONS: {
  value: InferOutput<typeof V_BRANCH_ACTIONS>;
  label: string;
  hint?: string;
}[] = [
  { value: "branch", label: "Branch" },
  { value: "worktree", label: "Worktree" },
];

export const NOOP_PROMPT_CACHE: PromptCache = {
  get: () => "",
  set: () => {},
  clear: () => {},
};

export type ConfigSource = "repository" | "global" | "none";

export type LoadedSetup = {
  config: InferOutput<typeof Config>;
  config_source: ConfigSource;
  git_root: string;
};

class ConfigLoadError extends Error {}

/* LOAD */
export function load_human_setup(
  cli_name: string,
  git_args: string | string[],
  create_config: boolean,
): LoadedSetup {
  try {
    return load_setup(cli_name, git_args, create_config);
  } catch (error) {
    if (!(error instanceof ConfigLoadError)) throw error;
    log_error(error.message);
    process.exit(0);
  }
}

export function load_setup(
  cli_name = " better-commits ",
  git_args: string | string[] = flags.git_args,
  create_config = true,
): LoadedSetup {
  clear_screen();
  log_intro(`${color.bgCyan(color.black(cli_name))}`);

  let global_config = null;
  const home_path = get_default_config_path();
  if (fs.existsSync(home_path)) {
    global_config = read_config_from_path(home_path);
  }

  const root = get_git_root(git_args);
  const root_path = get_repository_config_path(root);
  if (root_path) {
    log_step("Reading from Repository Config");
    const repo_config = read_config_from_path(root_path);
    return {
      config: global_config
        ? {
            ...repo_config,
            overrides: global_config.overrides.shell
              ? global_config.overrides
              : repo_config.overrides,
            confirm_with_editor: global_config.confirm_with_editor,
            cache_last_value: global_config.cache_last_value,
          }
        : repo_config,
      config_source: "repository",
      git_root: root,
    };
  }

  if (global_config) {
    log_step("Reading from Global Config");
    return {
      config: global_config,
      config_source: "global",
      git_root: root,
    };
  }

  const default_config = parse(Config, {});
  if (create_config) {
    log_step(
      `Config not found. Generating default ${CONFIG_FILE_NAME} at $HOME`,
    );
    fs.writeFileSync(home_path, DEFAULT_CONFIG_TEMPLATE);
  }
  return {
    config: default_config,
    config_source: "none",
    git_root: root,
  };
}

function read_config_from_path(config_path: string) {
  let res: unknown;
  try {
    const config_text = fs.readFileSync(config_path, "utf8");
    const jsonc =
      config_text.charCodeAt(0) === 0xfeff ? config_text.slice(1) : config_text;
    res = JSON.parse(stripJsonComments(jsonc, { trailingCommas: true }));
  } catch (err) {
    throw new ConfigLoadError(
      `Invalid JSON/JSONC config file at ${config_path}: ${err}`,
      {
        cause: err,
      },
    );
  }

  try {
    return parse(Config, res);
  } catch (err) {
    if (!(err instanceof ValiError)) throw err;
    const path = (err.issues[0].path ?? [])
      .map((item: { key?: unknown }) => item.key)
      .filter(
        (key: unknown): key is string | number =>
          typeof key === "string" || typeof key === "number",
      )
      .join(".");
    throw new ConfigLoadError(
      `Invalid Configuration at ${config_path}${path ? ` (${path})` : ""}: ${err.message}`,
      { cause: err },
    );
  }
}
/* END LOAD */

/*
rev-parse will fail in a --bare repository root
*/
export function get_git_root(
  git_args: string | string[] = flags.git_args,
): string {
  let path = ".";
  try {
    const output = Array.isArray(git_args)
      ? execFileSync("git", [...git_args, "rev-parse", "--show-toplevel"])
      : execSync(`git ${git_args} rev-parse --show-toplevel`);
    path = output.toString().trim();
  } catch (err) {
    log_warning(
      "Could not find git root. If in a --bare repository, ignore this warning.",
    );
  }
  return path;
}

function get_default_config_path(): string {
  return get_config_path(homedir()) ?? homedir() + "/" + CONFIG_FILE_NAME;
}

export function get_repository_config_path(root: string): string | null {
  return get_config_path(root);
}

function get_config_path(base_path: string): string | null {
  for (const file_name of CONFIG_FILE_NAMES) {
    const config_path = `${base_path}/${file_name}`;
    if (fs.existsSync(config_path)) return config_path;
  }

  return null;
}

export function get_package_version(): string {
  try {
    const package_json = JSON.parse(
      fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version?: string };

    return package_json.version ?? "unknown";
  } catch {
    return "unknown";
  }
}

export function addNewLine(arr: string[], i: number) {
  return i === arr.length - 1 ? "" : "\n";
}

export function clean_commit_title(title: string): string {
  const title_trimmed = title.trim();
  const remove_period = title_trimmed.endsWith(".");
  if (remove_period) {
    return title_trimmed.substring(0, title_trimmed.length - 1).trim();
  }
  return title.trim();
}

export function get_value_from_cache(
  config_store: PromptCache,
  key: string,
): string {
  try {
    return config_store.get(key) ?? "";
  } catch (err) {
    log_warning(
      `Could not access ${key} from cache. Check that the cache directory (defaults to "~/.config", or "$XDG_CONFIG_HOME" if set) exists. Set "cache_last_value" to false to disable.`,
    );
  }

  return "";
}

export function set_value_cache(
  config_store: PromptCache,
  key: string,
  value: string,
): void {
  try {
    config_store.set(key, value);
  } catch (err) {
    log_warning(
      `Could not access ${key} from cache. Check that the cache directory (defaults to "~/.config", or "$XDG_CONFIG_HOME" if set) exists. Set "cache_last_value" to false to disable.`,
    );
  }
}
