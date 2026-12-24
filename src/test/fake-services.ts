import { resolve } from "node:path";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import type { RepoContext, RunMode } from "../model";
import { Commands, type CommandOutput } from "../services/commands";
import { FileError, Files } from "../services/files";
import { GitHub } from "../services/github";
import { PrInput } from "../services/pr-input";
import { PromptCache } from "../services/prompt-cache";
import {
  Terminal,
  type Cancelled,
  type MultiselectOptions,
  type PromptError,
  type SelectOptions,
} from "../services/terminal";

export const repo: RepoContext = { cwd: "/tmp/repo", git_options: [] };
export const human: RunMode = {
  json: false,
  interactive: false,
  dry_run: false,
};
export const scripting: RunMode = { ...human, json: true };

export function git_output(
  status = 0,
  stdout = "",
  stderr = "",
): CommandOutput {
  return {
    status,
    signal: null,
    stdout,
    stderr,
    stdout_truncated: false,
    stderr_truncated: false,
    stdout_valid_utf8: true,
  };
}

export function fake_services() {
  const git = vi.fn<Commands["Service"]["git"]>(() =>
    Effect.die("Unexpected Git call"),
  );
  const hook = vi.fn<Commands["Service"]["hook"]>(() =>
    Effect.die("Unexpected hook call"),
  );
  const files = {
    exists: vi.fn<Files["Service"]["exists"]>(() => Effect.succeed(false)),
    read_text: vi.fn<Files["Service"]["read_text"]>((path) =>
      Effect.fail(new FileError({ path, message: `Missing file: ${path}` })),
    ),
    read_template: vi.fn<Files["Service"]["read_template"]>((_root, path) =>
      Effect.fail(
        new FileError({ path, message: `Missing template: ${path}` }),
      ),
    ),
    list_directory: vi.fn<Files["Service"]["list_directory"]>(() =>
      Effect.succeed([]),
    ),
    write_text: vi.fn<Files["Service"]["write_text"]>(() => Effect.void),
    realpath: vi.fn<Files["Service"]["realpath"]>((path) =>
      Effect.succeed(resolve(path)),
    ),
    check_directory: vi.fn<Files["Service"]["check_directory"]>(
      () => Effect.void,
    ),
  };
  const get = vi.fn<PromptCache["Service"]["get"]>(() =>
    Effect.succeed(undefined),
  );
  const set = vi.fn<PromptCache["Service"]["set"]>(() => Effect.void);
  const clear = vi.fn(() => undefined);
  const create_pr = vi.fn<GitHub["Service"]["create"]>(() =>
    Effect.die("Unexpected gh call"),
  );
  const can_prompt = vi.fn(() => false);
  const read_stdin = vi.fn<() => PrInput["Service"]["read"]>(() =>
    Effect.succeed(null),
  );
  const terminal = {
    banner: vi.fn<Terminal["Service"]["banner"]>(() => Effect.void),
    log: vi.fn<Terminal["Service"]["log"]>(() => Effect.void),
    note: vi.fn<Terminal["Service"]["note"]>(() => Effect.void),
    preview: vi.fn<Terminal["Service"]["preview"]>(() => Effect.void),
    columns: Effect.succeed(80),
    diagnostic: vi.fn<Terminal["Service"]["diagnostic"]>(() => Effect.void),
    confirm: vi.fn<Terminal["Service"]["confirm"]>(() => Effect.succeed(true)),
    text: vi.fn<Terminal["Service"]["text"]>(({ initialValue }) =>
      Effect.succeed(initialValue || "sample"),
    ),
    select: vi.fn<
      (
        options: SelectOptions<string>,
        autocomplete?: boolean,
      ) => Effect.Effect<string, Cancelled | PromptError>
    >((options) =>
      Effect.succeed(options.initialValue ?? options.options[0]?.value ?? ""),
    ),
    multiselect: vi.fn<
      (
        options: MultiselectOptions<string>,
        autocomplete?: boolean,
      ) => Effect.Effect<string[], Cancelled | PromptError>
    >((options) => Effect.succeed(options.initialValues ?? [])),
  };

  const layer = Layer.mergeAll(
    Layer.succeed(Commands, { git, hook }),
    Layer.succeed(Files, files),
    Layer.succeed(GitHub, { create: create_pr }),
    Layer.succeed(PrInput, { read: Effect.suspend(read_stdin) }),
    Layer.succeed(PromptCache, { get, set, clear: Effect.sync(clear) }),
    Layer.succeed(Terminal, {
      ...terminal,
      can_prompt: Effect.sync(can_prompt),
      select<Value extends string>(
        options: SelectOptions<Value>,
        autocomplete?: boolean,
      ) {
        const candidates: { value: Value }[] = options.options;
        return terminal.select(options, autocomplete).pipe(
          Effect.flatMap((choice) => {
            const value = candidates.find(
              (option) => option.value === choice,
            )?.value;
            return value === undefined
              ? Effect.die(`Test returned unknown choice: ${choice}`)
              : Effect.succeed(value);
          }),
        );
      },
      multiselect<Value extends string>(
        options: MultiselectOptions<Value>,
        autocomplete?: boolean,
      ) {
        const candidates: { value: Value }[] = options.options;
        return terminal
          .multiselect(options, autocomplete)
          .pipe(
            Effect.map((choices) =>
              candidates
                .filter((option) => choices.includes(option.value))
                .map((option) => option.value),
            ),
          );
      },
    }),
  );

  function run<A, E>(
    program: Effect.Effect<
      A,
      E,
      Commands | Files | Terminal | PromptCache | GitHub | PrInput
    >,
  ) {
    return Effect.runPromise(program.pipe(Effect.provide(layer)));
  }

  return {
    git,
    hook,
    files,
    cache: { get, set, clear },
    terminal: { ...terminal, can_prompt },
    create_pr,
    read_stdin,
    layer,
    run,
  };
}
