import * as p from "@clack/prompts";
import { validate_branch_name } from "../utils/validate-branch-name";
import { BranchRunnable } from "./branch-runnable";
import { USER_OUTPUT } from "../log";

export class BranchDescriptionPrompt extends BranchRunnable {
  async run(): Promise<void> {
    const description = await p.text({
      output: USER_OUTPUT,
      message: this.#message,
      placeholder: "",
      validate: (value) => this.#validate(value),
      initialValue: this.branch_state.description,
    });

    if (p.isCancel(description)) process.exit(0);
    this.#run_post_effects(description ?? "");
  }

  get #message(): string {
    return "Type a short description";
  }

  get #max_length(): number {
    return this.config.branch_description.max_length;
  }

  #validate(value: string | undefined): string | undefined {
    if (!value) return "Please enter a description";
    if (value.length > this.#max_length) {
      return `Exceeded max length. Description max [${this.#max_length}]`;
    }
    return validate_branch_name(value.replace(/\s+/g, "-").toLowerCase());
  }

  #run_post_effects(prompt_result: string): void {
    this.branch_state.description = prompt_result
      .replace(/\s+/g, "-")
      .toLowerCase();
  }
}
