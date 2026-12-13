#! /usr/bin/env node

import * as p from "@clack/prompts";
import fs from "fs";
import color from "picocolors";
import { DEFAULT_CONFIG_TEMPLATE } from "./default-config-template";
import {
  CONFIG_FILE_NAME,
  get_git_root,
  get_repository_config_path,
} from "./utils";
import {
  USER_OUTPUT,
  clear_screen,
  log_error,
  log_intro,
  log_outro,
  log_success,
} from "./log";

await create_init_config();

export async function create_init_config() {
  clear_screen();
  log_intro(`${color.bgCyan(color.black(" better-commits-init "))}`);
  const root = get_git_root();
  const existing_config_path = get_repository_config_path(root);
  const root_path = `${root}/${CONFIG_FILE_NAME}`;

  if (existing_config_path) {
    const should_overwrite = (await p.confirm({
      output: USER_OUTPUT,
      message: `${existing_config_path.split("/").pop()} already exists. Replace with default ${CONFIG_FILE_NAME}?`,
    })) as boolean;

    if (p.isCancel(should_overwrite) || !should_overwrite) {
      log_outro("Cancelled");
      return;
    }
  }

  try {
    fs.writeFileSync(root_path, DEFAULT_CONFIG_TEMPLATE);
  } catch {
    log_error(
      `${color.red("Could not determine git root folder. better-commits-init must be used in a git repository")}`,
    );
  }
  log_success(
    `${color.green(`Successfully created ${root_path.split("/").pop()}`)}`,
  );
  log_outro(
    `Run ${color.bgBlack(color.white("better-commits"))} to start the CLI`,
  );
}
