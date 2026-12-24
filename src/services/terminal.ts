import type { Writable } from "node:stream";
import * as p from "@clack/prompts";
import { getColumns, wrapTextWithPrefix } from "@clack/core";
import { Context, Effect, Layer, Schema } from "effect";
import color from "picocolors";
import { error_message } from "../errors";
import {
  USER_OUTPUT,
  clear_screen,
  log_error,
  log_info,
  log_intro,
  log_note,
  log_outro,
  log_preview,
  log_step,
  log_success,
  log_warning,
} from "../log";
import { autocompleteMultiselect } from "../prompts/autocomplete-multiselect";

export class Cancelled extends Schema.TaggedError<
  Cancelled,
  { readonly brand: unique symbol }
>()("Cancelled", {}) {}
export class PromptError extends Schema.TaggedError<
  PromptError,
  { readonly brand: unique symbol }
>()("PromptError", {
  message: Schema.String,
}) {}

type PromptEffect<Value> = Effect.Effect<Value, Cancelled | PromptError>;
type PromptOptions<Options> = Omit<Options, "input" | "output" | "signal">;
export type TextOptions = PromptOptions<Parameters<typeof p.text>[0]> & {
  hint?: string;
};
export type SelectOptions<Value extends string> = PromptOptions<
  Parameters<typeof p.select<Value>>[0]
>;
export type MultiselectOptions<Value extends string> = PromptOptions<
  Parameters<typeof p.multiselect<Value>>[0]
>;

const logs = {
  step: log_step,
  info: log_info,
  success: log_success,
  warn: log_warning,
  error: log_error,
  outro: log_outro,
};

export class Terminal extends Context.Service<
  Terminal,
  {
    banner(name: string): Effect.Effect<void>;
    log(level: keyof typeof logs, message: string): Effect.Effect<void>;
    note(message: string, title: string): Effect.Effect<void>;
    preview(text: string, frame: "guide" | "self"): Effect.Effect<void>;
    readonly columns: Effect.Effect<number>;
    diagnostic(text: string): Effect.Effect<void>;
    readonly can_prompt: Effect.Effect<boolean>;
    confirm(message: string, initial_value?: boolean): PromptEffect<boolean>;
    text(options: TextOptions): PromptEffect<string>;
    select<Value extends string>(
      options: SelectOptions<Value>,
      autocomplete?: boolean,
    ): PromptEffect<Value>;
    multiselect<Value extends string>(
      options: MultiselectOptions<Value>,
      autocomplete?: boolean,
    ): PromptEffect<Value[]>;
  }
>()("better-commits/services/Terminal") {
  static readonly layer = Layer.succeed(Terminal, {
    banner: (name) =>
      Effect.sync(() => {
        clear_screen();
        log_intro(color.bgCyan(color.black(name)));
      }),
    log: (level, message) => Effect.sync(() => logs[level](message)),
    note: (message, title) =>
      Effect.sync(() => log_note(message, title, { format: (line) => line })),
    preview: (text, frame) => Effect.sync(() => log_preview(text, frame)),
    columns: Effect.sync(() => getColumns(USER_OUTPUT)),
    diagnostic: (text) =>
      Effect.sync(() => {
        USER_OUTPUT.write(text);
      }),
    can_prompt: Effect.sync(() =>
      Boolean(process.stdin.isTTY && USER_OUTPUT.isTTY),
    ),
    confirm: (message, initialValue) =>
      ask((signal) =>
        p.confirm({ message, initialValue, signal, output: USER_OUTPUT }),
      ),
    text: ({ hint, ...options }) =>
      ask((signal) =>
        p.text({
          ...options,
          message: hint
            ? hint_message(options.message, hint, USER_OUTPUT)
            : options.message,
          signal,
          output: USER_OUTPUT,
        }),
      ),
    select: (options, autocomplete = false) =>
      ask((signal) => {
        const props = { ...options, signal, output: USER_OUTPUT };
        return autocomplete ? p.autocomplete(props) : p.select(props);
      }),
    multiselect<Value extends string>(
      options: MultiselectOptions<Value>,
      autocomplete = false,
    ) {
      return ask<Value[]>((signal) => {
        const props = { ...options, signal, output: USER_OUTPUT };
        return autocomplete
          ? autocompleteMultiselect<Value>(props)
          : p.multiselect<Value>(props);
      });
    },
  });
}

const EOF = Symbol("input ended");

// Clack doesn't put a text prompt's extra message lines on its guide.
export function hint_message(message: string, hint: string, output: Writable) {
  const bar = `${color.gray(p.S_BAR)}  `;
  return `${message}\n${wrapTextWithPrefix(output, color.dim(hint), bar)}`;
}

const ask = Effect.fnUntraced(function* <Value>(
  run: (signal: AbortSignal) => Promise<Value | symbol>,
) {
  const value = yield* Effect.tryPromise({
    try: (signal) => prompt_until_eof(run, signal),
    catch: (error) => new PromptError({ message: error_message(error) }),
  });
  if (value === EOF || p.isCancel(value)) return yield* new Cancelled();
  return value;
});

async function prompt_until_eof<Value>(
  run: (signal: AbortSignal) => Promise<Value | symbol>,
  signal: AbortSignal,
) {
  // Clack handles its own cancel key, but readline EOF alone doesn't resolve
  // a Clack prompt. Close it via the same abort path as runtime interruption.
  const input = process.stdin;
  if (input.readableEnded || input.destroyed) return EOF;
  const eof = new AbortController();
  const on_end = () => eof.abort();
  input.once("end", on_end);
  try {
    return await run(AbortSignal.any([signal, eof.signal]));
  } finally {
    input.off("end", on_end);
  }
}
