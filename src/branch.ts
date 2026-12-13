#! /usr/bin/env node

import { FilePromptCache, PromptCache } from "./prompt-cache";
import { chdir } from "process";
import { InferOutput, ValiError, parse } from "valibot";
import { BranchState, CommitState, Config } from "./valibot-state";
import {
  load_setup,
  get_git_root,
  NOOP_PROMPT_CACHE,
  ConfigSource,
} from "./utils";
import { BranchRunnable } from "./prompts/branch-runnable";
import { BranchCheckoutPrompt } from "./prompts/branch-checkout.prompt";
import { BranchUserPrompt } from "./prompts/branch-user.prompt";
import { BranchTypePrompt } from "./prompts/branch-type.prompt";
import { BranchScopePrompt } from "./prompts/branch-scope.prompt";
import { BranchTicketPrompt } from "./prompts/branch-ticket.prompt";
import { BranchVersionPrompt } from "./prompts/branch-version.prompt";
import { BranchDescriptionPrompt } from "./prompts/branch-description.prompt";
import { BranchConfirmPrompt } from "./prompts/branch-confirm.prompt";
import { branch_flags } from "./branch-args";
import { print_help_text } from "./branch-help";
import { log_error, log_step } from "./log";
import { create_strict_branch_state } from "./utils/no-interactive-validation";
import { get_package_version } from "./utils";
import { enable_json_mode, exit_with_json, is_json_mode } from "./json-output";
import { build_branch_payload } from "./utils/json-payload";

type PromptCtor = new (
  config: InferOutput<typeof Config>,
  commit_state: InferOutput<typeof BranchState>,
  prompt_cache: PromptCache,
) => BranchRunnable;

const promptCtors: PromptCtor[] = [
  BranchCheckoutPrompt,
  BranchUserPrompt,
  BranchTypePrompt,
  BranchTicketPrompt,
  BranchScopePrompt,
  BranchVersionPrompt,
  BranchDescriptionPrompt,
  BranchConfirmPrompt,
];

if (branch_flags.json) enable_json_mode();

if (branch_flags.json && branch_flags.interactive_requested) {
  exit_with_json(
    build_branch_payload({
      version: get_package_version(),
      dry_run: branch_flags.dry_run,
      error:
        "--json is non-interactive: a prompt session cannot be one json document. Drop --interactive.",
    }),
    1,
  );
}

const { config, config_source } = load_setup(
  " better-branch ",
  branch_flags.git_options,
);

main(config, config_source).catch((error: unknown) => {
  if (!is_json_mode()) throw error;
  exit_with_json(
    build_branch_payload({
      version: get_package_version(),
      dry_run: branch_flags.dry_run,
      error: error instanceof Error ? error.message : String(error),
    }),
    1,
  );
});

async function main(
  config: InferOutput<typeof Config>,
  config_source: ConfigSource,
) {
  chdir(get_git_root(branch_flags.git_options));

  if (branch_flags.version) {
    const version = get_package_version();
    log_step("Better Commits v" + version);
    return;
  }

  if (branch_flags.help) {
    print_help_text(config, config_source);
    return;
  }

  const branch_state = parse(BranchState, branch_flags.branch_state);

  if (!branch_flags.interactive) {
    try {
      parse(create_strict_branch_state(config), branch_state);
    } catch (err) {
      const message =
        err instanceof ValiError
          ? `Invalid branch input: ${err.message}`
          : `Failed to validate branch input: ${err}`;
      if (branch_flags.json) {
        exit_with_json(
          build_branch_payload({
            version: get_package_version(),
            dry_run: branch_flags.dry_run,
            error: message,
          }),
          1,
        );
      }
      log_error(message);
      process.exit(1);
    }
  }

  const prompt_cache = config.cache_last_value
    ? new FilePromptCache()
    : NOOP_PROMPT_CACHE;
  const prompts_to_run = branch_flags.interactive
    ? promptCtors
    : [BranchConfirmPrompt];
  for (const Prompt of prompts_to_run) {
    await new Prompt(config, branch_state, prompt_cache).run();
  }
}

// TODO: No idea what's happening here
// If you don't use CommitState, (even in unreachable code), parse fails on Config
void CommitState;
