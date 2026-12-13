import * as p from "@clack/prompts";
import { StdioOptions, execSync } from "child_process";
import { flags } from "../args";
import { Runnable } from "./runnable";
import { dry_run_message } from "../utils/messages";
import { build_commit_string } from "../utils/build-commit-string";
import { ensure_staged_changes, has_staged_changes } from "../git";
import { emit_json, exit_with_json, is_json_mode } from "../json-output";
import { build_commit_payload } from "../utils/json-payload";
import { get_package_version } from "../utils";
import {
  log_error,
  log_info,
  log_note,
  log_success,
  USER_OUTPUT,
} from "../log";

const NO_STAGED_CHANGES =
  'no changes added to commit (use "git add" and/or "git commit -a")';

export class CommitConfirmPrompt extends Runnable {
  async run(): Promise<void> {
    if (!flags.interactive) this.#check_staged_changes();

    if (this.#confirm_with_editor) {
      execSync(`${this.#commit_command} --edit`, this.#git_command_options);
      process.exit(0);
    }

    if (this.#print_commit_output) {
      log_note(
        build_commit_string({
          commit_state: this.commit_state,
          config: this.config,
          colorize: true,
          escape_quotes: false,
          include_trailer: true,
        }),
        "Commit Preview",
        { format: (line) => line },
      );
    }

    const continue_commit = await this.#get_continue_commit();
    if (!continue_commit) {
      log_info("Exiting without commit");
      process.exit(0);
    }

    if (is_json_mode()) {
      this.#commit_with_json_output();
      return;
    }

    try {
      log_info(
        flags.dry_run
          ? dry_run_message("Committing changes...")
          : "Committing changes...",
      );
      execSync(
        this.#commit_command,
        flags.dry_run
          ? this.#git_command_options_quiet
          : this.#git_command_options,
      );
    } catch (err) {
      log_error("Something went wrong when committing: " + err);
      return;
    }

    this.#run_post_effects();
  }

  #check_staged_changes(): void {
    // Json mode reports the same condition as a failed document instead of a
    // bare exit, so a caller can tell "nothing staged" from "no changes".
    if (!is_json_mode()) {
      ensure_staged_changes();
      return;
    }

    if (has_staged_changes()) return;

    exit_with_json(
      build_commit_payload({
        version: get_package_version(),
        dry_run: flags.dry_run,
        state: this.commit_state,
        error: NO_STAGED_CHANGES,
      }),
      1,
    );
  }

  #commit_with_json_output(): void {
    const version = get_package_version();
    const result = {
      message: this.#commit_message,
      git_command: this.#commit_command,
    };

    let output = "";
    try {
      output = execSync(
        this.#commit_command,
        this.#git_command_options_quiet,
      ).toString();
    } catch (err) {
      exit_with_json(
        build_commit_payload({
          version,
          dry_run: flags.dry_run,
          state: this.commit_state,
          result: { ...result, output: error_output(err) },
          error: `commit failed: ${error_message(err)}`,
        }),
        1,
      );
    }

    if (flags.dry_run) {
      emit_json(
        build_commit_payload({
          version,
          dry_run: true,
          state: this.commit_state,
          result: {
            ...result,
            committed: false,
            branch: this.#git_output(["branch", "--show-current"]),
            output: output.trim(),
          },
        }),
      );
      return;
    }

    const sha = this.#git_output(["rev-parse", "--short", "HEAD"]);
    emit_json(
      build_commit_payload({
        version,
        dry_run: false,
        state: this.commit_state,
        result: {
          ...result,
          committed: true,
          sha: sha || null,
          branch: this.#git_output(["branch", "--show-current"]),
          output: output.trim(),
        },
      }),
    );
    this.#run_post_effects();
  }

  #git_output(args: string[]): string {
    try {
      return execSync(`git ${flags.git_args} ${args.join(" ")}`, {
        stdio: "pipe",
      })
        .toString()
        .trim();
    } catch {
      return "";
    }
  }

  get #confirm_with_editor(): boolean {
    return flags.interactive && this.config.confirm_with_editor;
  }

  get #print_commit_output(): boolean {
    return this.config.print_commit_output;
  }

  get #confirm_commit(): boolean {
    return this.config.confirm_commit;
  }

  /* git writes to our stderr, never to our stdout: `1` is the document. */
  get #git_command_options(): { stdio: StdioOptions; shell?: string } {
    const stdio: StdioOptions = ["inherit", 2, 2];
    return this.config.overrides.shell
      ? { shell: this.config.overrides.shell, stdio }
      : { stdio };
  }

  get #git_command_options_quiet(): { stdio: StdioOptions; shell?: string } {
    return this.config.overrides.shell
      ? { shell: this.config.overrides.shell, stdio: "pipe" as StdioOptions }
      : { stdio: "pipe" as StdioOptions };
  }

  get #commit_message(): string {
    return build_commit_string({
      commit_state: this.commit_state,
      config: this.config,
      colorize: false,
      escape_quotes: false,
      include_trailer: true,
    });
  }

  get #trailer_arg(): string {
    return this.commit_state.trailer
      ? `--trailer="${this.commit_state.trailer}"`
      : "";
  }

  get #commit_command(): string {
    const git_prefix = ["git", flags.git_args, "commit"]
      .filter(Boolean)
      .join(" ");

    return `${git_prefix} -m "${build_commit_string({
      commit_state: this.commit_state,
      config: this.config,
      colorize: false,
      escape_quotes: true,
      include_trailer: false,
    })}" ${this.#trailer_arg} ${this.#dry_run_args}`.trim();
  }

  get #dry_run_args(): string {
    return flags.dry_run ? "--dry-run --porcelain --untracked-files=no" : "";
  }

  async #get_continue_commit(): Promise<boolean> {
    if (!flags.interactive) return true;
    if (!this.#confirm_commit) return true;

    // dry_run_message
    const continue_commit = (await p.confirm({
      output: USER_OUTPUT,
      message: flags.dry_run
        ? dry_run_message("Confirm Commit?")
        : "Confirm Commit?",
    })) as boolean;
    if (p.isCancel(continue_commit)) process.exit(0);
    return continue_commit;
  }

  #run_post_effects(): void {
    log_success("Commit Complete");

    const user_name = this.prompt_cache.get("username");
    this.prompt_cache.clear();
    if (user_name) this.prompt_cache.set("username", user_name);
  }
}

function error_message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function error_output(err: unknown): string {
  if (typeof err !== "object" || err === null) return "";
  const { stdout, stderr } = err as { stdout?: unknown; stderr?: unknown };
  return [stdout, stderr]
    .map((value) => (value ? value.toString().trim() : ""))
    .filter(Boolean)
    .join("\n");
}
