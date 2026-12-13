#! /usr/bin/env node

import { chdir } from "process";
import { InferInput, InferOutput, ValiError, parse } from "valibot";
import { CommitState, Config } from "./valibot-state";
import {
  load_setup,
  get_git_root,
  NOOP_PROMPT_CACHE,
  ConfigSource,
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
import { get_package_version } from "./utils";
import { infer_not_interactive } from "./utils/infer";
import { print_help_text } from "./help";
import { log_error, log_step } from "./log";
import { enable_json_mode, exit_with_json, is_json_mode } from "./json-output";
import { build_commit_payload } from "./utils/json-payload";

type PromptCtor = new (
  config: InferOutput<typeof Config>,
  commit_state: InferOutput<typeof CommitState>,
  prompt_cache: PromptCache,
) => Runnable;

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

if (flags.json) enable_json_mode();

if (flags.json && flags.interactive_requested) {
  exit_with_json(
    build_commit_payload({
      version: get_package_version(),
      dry_run: flags.dry_run,
      error:
        "--json is non-interactive: a prompt session cannot be one json document. Drop --interactive.",
    }),
    1,
  );
}

const { config, config_source } = load_setup();

main(config, config_source).catch((error: unknown) => {
  if (!is_json_mode()) throw error;
  exit_with_json(
    build_commit_payload({
      version: get_package_version(),
      dry_run: flags.dry_run,
      error: error instanceof Error ? error.message : String(error),
    }),
    1,
  );
});

export async function main(
  config: InferOutput<typeof Config>,
  config_source: ConfigSource,
) {
  chdir(get_git_root());

  if (flags.version) {
    const version = get_package_version();
    log_step("Better Commits v" + version);
    return;
  }

  if (flags.help) {
    print_help_text(config, config_source);
    return;
  }

  const infer_state = infer_not_interactive(config);
  const flags_plus_infer: InferInput<typeof CommitState> = {
    ...flags.commit_state,
    type: (flags.commit_state.type || infer_state?.type) ?? "",
    scope: (flags.commit_state.scope || infer_state?.scope) ?? "",
    ticket: (flags.commit_state.ticket || infer_state?.ticket) ?? "",
  };

  const commit_state = parse(CommitState, flags_plus_infer);

  if (!flags.interactive) {
    try {
      parse(create_strict_commit_state(config), commit_state);
    } catch (err) {
      const message =
        err instanceof ValiError
          ? `Invalid commit input: ${err.message}`
          : `Failed to validate commit input: ${err}`;
      if (flags.json) {
        exit_with_json(
          build_commit_payload({
            version: get_package_version(),
            dry_run: flags.dry_run,
            error: message,
          }),
          1,
        );
      }
      log_error(message);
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
