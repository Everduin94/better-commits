#! /usr/bin/env node

import { FilePromptCache, PromptCache } from "./prompt-cache";
import { chdir } from "process";
import { InferOutput, ValiError, parse } from "valibot";
import { BranchState, CommitState, Config } from "./valibot-state";
import {
  load_human_setup,
  load_setup,
  NOOP_PROMPT_CACHE,
  LoadedSetup,
  get_package_version,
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
import { reject_interactive_json, run_json } from "./json-output";
import { absolute_git_options } from "./json-git";
import { build_branch_payload } from "./utils/json-payload";

type PromptCtor = new (
  config: InferOutput<typeof Config>,
  branch_state: InferOutput<typeof BranchState>,
  prompt_cache: PromptCache,
) => BranchRunnable;

const cli_name = " better-branch ";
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

if (
  branch_flags.json &&
  (!branch_flags.help ||
    branch_flags.version ||
    branch_flags.interactive_requested)
) {
  const metadata = {
    version: get_package_version(),
    dry_run: branch_flags.dry_run,
  };
  let state: InferOutput<typeof BranchState> | undefined;
  void run_json(
    async () => {
      reject_interactive_json(branch_flags.interactive_requested);
      if (branch_flags.version) return build_branch_payload(metadata);

      const git_options = absolute_git_options(branch_flags.git_options);
      const { config, git_root } = load_setup(cli_name, git_options);
      chdir(git_root);
      state = parse(BranchState, branch_flags.branch_state);
      const error = validate_branch_input(config, state);
      if (error) return build_branch_payload({ ...metadata, state, error });

      const prompt = new BranchConfirmPrompt(config, state, NOOP_PROMPT_CACHE);
      const outcome = await prompt.run_json(git_options);
      return build_branch_payload({ ...metadata, state, ...outcome });
    },
    (error) => build_branch_payload({ ...metadata, state, error }),
  );
} else if (branch_flags.version) {
  log_step("Better Commits v" + get_package_version());
} else {
  void main(
    load_human_setup(cli_name, branch_flags.git_options, !branch_flags.help),
  );
}

async function main({ config, config_source, git_root }: LoadedSetup) {
  chdir(git_root);

  if (branch_flags.help) {
    print_help_text(config, config_source);
    return;
  }

  const branch_state = parse(BranchState, branch_flags.branch_state);
  if (!branch_flags.interactive) {
    const error = validate_branch_input(config, branch_state);
    if (error) {
      log_error(error);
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

function validate_branch_input(
  config: InferOutput<typeof Config>,
  state: InferOutput<typeof BranchState>,
): string | undefined {
  try {
    parse(create_strict_branch_state(config), state);
  } catch (err) {
    return err instanceof ValiError
      ? `Invalid branch input: ${err.message}`
      : `Failed to validate branch input: ${err}`;
  }
}

// Keep CommitState in the branch bundle (parse(Config) otherwise fails).
void CommitState;
