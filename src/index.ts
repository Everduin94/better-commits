#! /usr/bin/env node

import { chdir } from "process";
import { InferInput, InferOutput, ValiError, parse } from "valibot";
import { CommitState, Config } from "./valibot-state";
import {
  load_human_setup,
  load_setup,
  NOOP_PROMPT_CACHE,
  ConfigSource,
  get_git_root,
  get_package_version,
} from "./utils";
import { create_strict_commit_state } from "./utils/no-interactive-validation";
import { FilePromptCache, PromptCache } from "./prompt-cache";
import { CommitTypePrompt } from "./prompts/commit-type.prompt";
import { Runnable } from "./prompts/runnable";
import { CommitScopePrompt } from "./prompts/commit-scope.prompt";
import { CommitTicketPrompt } from "./prompts/commit-ticket.prompt";
import { CommitTitlePrompt } from "./prompts/commit-title.prompt";
import { CommitBodyPrompt } from "./prompts/commit-body.prompt";
import { CommitFooterPrompt } from "./prompts/commit-footer.prompt";
import { CommitConfirmPrompt } from "./prompts/commit-confirm.prompt";
import { CommitStatusPrompt } from "./prompts/commit-status.prompt";
import { flags } from "./args";
import { infer_not_interactive } from "./utils/infer";
import { print_help_text } from "./help";
import { log_error, log_step } from "./log";
import { reject_interactive_json, run_json } from "./json-output";
import { absolute_git_options } from "./json-git";
import { build_commit_payload } from "./utils/json-payload";

type PromptCtor = new (
  config: InferOutput<typeof Config>,
  commit_state: InferOutput<typeof CommitState>,
  prompt_cache: PromptCache,
) => Runnable;

const cli_name = " better-commits ";
const promptCtors: PromptCtor[] = [
  CommitStatusPrompt,
  CommitTypePrompt,
  CommitScopePrompt,
  CommitTicketPrompt,
  CommitTitlePrompt,
  CommitBodyPrompt,
  CommitFooterPrompt,
  CommitConfirmPrompt,
];

if (
  flags.json &&
  (!flags.help || flags.version || flags.interactive_requested)
) {
  const metadata = { version: get_package_version(), dry_run: flags.dry_run };
  let state: InferOutput<typeof CommitState> | undefined;
  void run_json(
    async () => {
      reject_interactive_json(flags.interactive_requested);
      if (flags.version) return build_commit_payload(metadata);

      const git_options = absolute_git_options(flags.git_options);
      const { config, git_root } = load_setup(cli_name, git_options);
      chdir(git_root);
      state = resolve_commit_state(config, git_options);
      const error = validate_commit_input(config, state);
      if (error) return build_commit_payload({ ...metadata, state, error });

      // Scripting never loads or modifies the interactive prompt cache.
      const prompt = new CommitConfirmPrompt(config, state, NOOP_PROMPT_CACHE);
      const outcome = await prompt.run_json(git_options);
      return build_commit_payload({ ...metadata, state, ...outcome });
    },
    (error) => build_commit_payload({ ...metadata, state, error }),
  );
} else if (flags.version) {
  log_step("Better Commits v" + get_package_version());
} else {
  const { config, config_source, git_root } = load_human_setup(
    cli_name,
    flags.git_args,
    !flags.help,
  );
  void main(config, config_source, git_root);
}

export async function main(
  config: InferOutput<typeof Config>,
  config_source: ConfigSource,
  git_root = get_git_root(),
) {
  chdir(git_root);

  if (flags.version) {
    log_step("Better Commits v" + get_package_version());
    return;
  }

  if (flags.help) {
    print_help_text(config, config_source);
    return;
  }

  const commit_state = resolve_commit_state(config);
  if (!flags.interactive) {
    const error = validate_commit_input(config, commit_state);
    if (error) {
      log_error(error);
      process.exit(0);
    }
  }

  const prompt_cache = config.cache_last_value
    ? new FilePromptCache()
    : NOOP_PROMPT_CACHE;
  const prompts_to_run = flags.interactive
    ? promptCtors
    : [CommitConfirmPrompt];

  for (const Prompt of prompts_to_run) {
    await new Prompt(config, commit_state, prompt_cache).run();
  }
}

function resolve_commit_state(
  config: InferOutput<typeof Config>,
  git_options?: string[],
) {
  const infer_state = infer_not_interactive(config, git_options);
  const flags_plus_infer: InferInput<typeof CommitState> = {
    ...flags.commit_state,
    type: (flags.commit_state.type || infer_state?.type) ?? "",
    scope: (flags.commit_state.scope || infer_state?.scope) ?? "",
    ticket: (flags.commit_state.ticket || infer_state?.ticket) ?? "",
  };
  return parse(CommitState, flags_plus_infer);
}

function validate_commit_input(
  config: InferOutput<typeof Config>,
  state: InferOutput<typeof CommitState>,
): string | undefined {
  try {
    parse(create_strict_commit_state(config), state);
  } catch (err) {
    return err instanceof ValiError
      ? `Invalid commit input: ${err.message}`
      : `Failed to validate commit input: ${err}`;
  }
}
