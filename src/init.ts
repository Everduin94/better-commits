#! /usr/bin/env node

import { Effect } from "effect";
import { parse_runtime_flags } from "./args";
import { run_cli } from "./cli/run";
import { invocation_repo } from "./git";
import { init_config } from "./workflows/init";

const flags = parse_runtime_flags(process.argv.slice(2));
await run_cli(import.meta.url, ({ cwd }) =>
  cwd.pipe(
    Effect.flatMap((path) =>
      init_config(invocation_repo(path, flags.git_options)),
    ),
    Effect.as({ exit_code: 0 }),
  ),
);
