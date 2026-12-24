import * as p from "@clack/prompts";
import color from "picocolors";

/**
 * Everything a human reads goes to stderr: logs, prompt frames, notes.
 *
 * stdout carries one thing only, the json document, so `better-commits | jq`
 * never has a clack frame mixed into it. The exception is `--help`, which is
 * the text the invocation asked for.
 */
export const USER_OUTPUT = process.stderr;

type NoteOptions = NonNullable<Parameters<typeof p.note>[2]>;

export function log_info(message: string): void {
  p.log.info(message, { output: USER_OUTPUT });
}

export function log_success(message: string): void {
  p.log.success(message, { output: USER_OUTPUT });
}

export function log_step(message: string): void {
  p.log.step(message, { output: USER_OUTPUT });
}

export function log_warning(message: string): void {
  p.log.warn(message, { output: USER_OUTPUT });
}

export function log_error(message: string): void {
  p.log.error(message, { output: USER_OUTPUT });
}

export function log_note(
  message: string,
  title?: string,
  options?: Omit<NoteOptions, "output">,
): void {
  p.note(message, title, { ...options, output: USER_OUTPUT });
}

export function log_intro(message: string): void {
  p.intro(message, { output: USER_OUTPUT });
}

export function log_outro(message: string): void {
  p.outro(message, { output: USER_OUTPUT });
}

export function clear_screen(): void {
  if (!USER_OUTPUT.isTTY) return;
  USER_OUTPUT.write("\u001b[2J\u001b[0;0H");
}

/**
 * A commit preview. "guide" lines go inside the flow's guide, the first one on
 * a step marker, like a log step. "self" is the theme's own picture, guide
 * included.
 */
export function log_preview(text: string, frame: "guide" | "self"): void {
  if (frame === "self") {
    USER_OUTPUT.write(`${text}\n`);
    return;
  }
  p.log.message(text.split("\n"), {
    symbol: color.green(p.S_STEP_SUBMIT),
    output: USER_OUTPUT,
  });
}
