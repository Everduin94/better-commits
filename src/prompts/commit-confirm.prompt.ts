import * as p from "@clack/prompts";
import { StdioOptions, execSync } from "child_process";
import { flags } from "../args";
import { Runnable } from "./runnable";
import { dry_run_message } from "../utils/messages";
import { build_commit_string } from "../utils/build-commit-string";
import { ensure_staged_changes } from "../git";
import { error_message } from "../json-output";
import { CommitResult, OperationResult } from "../utils/json-payload";
import { git_result_output, git_status_message, run_git } from "../json-git";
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
    if (!flags.interactive) ensure_staged_changes();

    if (flags.interactive && this.config.confirm_with_editor) {
      execSync(`${this.#commit_command} --edit`, this.#git_command_options);
      process.exit(0);
    }

    this.#print_preview();
    const continue_commit = await this.#get_continue_commit();
    if (!continue_commit) {
      log_info("Exiting without commit");
      process.exit(0);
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

  async run_json(
    git_options: string[],
  ): Promise<OperationResult<CommitResult>> {
    const staged = await run_git([
      ...git_options,
      "diff",
      "--cached",
      "--quiet",
    ]);
    if (staged.status === 0) return { error: NO_STAGED_CHANGES };
    if (staged.status !== 1) {
      git_result_output(staged);
      return {
        error: `Failed to check staged changes: ${git_status_message(staged)}`,
      };
    }

    this.#print_preview();
    const args = [
      ...git_options,
      "commit",
      "-m",
      build_commit_string({
        commit_state: this.commit_state,
        config: this.config,
      }),
      ...(this.commit_state.trailer
        ? [`--trailer=${this.commit_state.trailer}`]
        : []),
      ...this.#dry_run_args,
    ];
    const git_cwd = process.cwd();
    const result: Partial<CommitResult> = {
      planned_message: build_commit_string({
        commit_state: this.commit_state,
        config: this.config,
        include_trailer: true,
      }),
      git_command: this.#format_commit_command(git_options.join(" ")),
      git_argv: ["git", ...args],
      git_cwd,
      committed: false,
    };

    try {
      const output = await run_git(args, git_cwd);
      Object.assign(result, git_result_output(output));
      if (output.status !== 0) {
        return {
          result,
          error: `Commit failed: ${git_status_message(output)}`,
        };
      }

      if (!flags.dry_run) {
        result.committed = true;
        const metadata = await run_git(
          [
            ...git_options,
            "show",
            "--no-patch",
            "--no-show-signature",
            "--format=format:%H%x00%B",
            "HEAD",
            "--",
          ],
          git_cwd,
        );
        const separator = metadata.stdout.indexOf("\0");
        if (metadata.status !== 0 || separator < 1) {
          git_result_output(metadata);
          return {
            result,
            error: "Commit succeeded but Git did not return its metadata",
          };
        }
        result.sha = metadata.stdout.slice(0, separator);
        if (metadata.stdout_truncated) {
          return {
            result,
            error:
              "Commit succeeded but its message exceeded the capture limit",
          };
        }
        result.message = metadata.stdout
          .slice(separator + 1)
          .replace(/\n+$/, "");
      }

      const branch = await run_git(
        [...git_options, "branch", "--show-current"],
        git_cwd,
      );
      if (branch.status !== 0) {
        git_result_output(branch);
        return {
          result,
          error: `Failed to read the current branch: ${git_status_message(branch)}`,
        };
      }
      result.branch = branch.stdout.trim() || null;
      if (result.committed) log_success("Commit Complete");
      return { result };
    } catch (error) {
      const context = result.committed
        ? "Commit succeeded but could not read its result"
        : "Commit failed";
      return { result, error: `${context}: ${error_message(error)}` };
    }
  }

  #print_preview(): void {
    if (!this.config.print_commit_output) return;
    log_note(
      build_commit_string({
        commit_state: this.commit_state,
        config: this.config,
        colorize: true,
        include_trailer: true,
      }),
      "Commit Preview",
      { format: (line) => line },
    );
  }

  /* Route human Git output away from stdout. */
  get #git_command_options(): { stdio: StdioOptions; shell?: string } {
    return { stdio: ["inherit", 2, 2], shell: this.config.overrides.shell };
  }

  get #git_command_options_quiet(): { stdio: StdioOptions; shell?: string } {
    return { stdio: "pipe", shell: this.config.overrides.shell };
  }

  get #commit_command(): string {
    return this.#format_commit_command(flags.git_args);
  }

  #format_commit_command(git_args: string): string {
    const git_prefix = ["git", git_args, "commit"].filter(Boolean).join(" ");
    const message = build_commit_string({
      commit_state: this.commit_state,
      config: this.config,
      escape_quotes: true,
    });
    const trailer = this.commit_state.trailer
      ? `--trailer="${this.commit_state.trailer}"`
      : "";
    return [`${git_prefix} -m "${message}"`, trailer, ...this.#dry_run_args]
      .filter(Boolean)
      .join(" ");
  }

  get #dry_run_args(): string[] {
    return flags.dry_run
      ? ["--dry-run", "--porcelain", "--untracked-files=no"]
      : [];
  }

  async #get_continue_commit(): Promise<boolean> {
    if (!flags.interactive || !this.config.confirm_commit) return true;

    const continue_commit = await p.confirm({
      output: USER_OUTPUT,
      message: flags.dry_run
        ? dry_run_message("Confirm Commit?")
        : "Confirm Commit?",
    });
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
