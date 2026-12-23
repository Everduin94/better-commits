#! /usr/bin/env node

import { pull_request_program } from "./cli/pull-request-command";
import { run_cli } from "./cli/run";
import { parse_pr_options } from "./utils/pr/options";

const options = parse_pr_options(process.argv.slice(2));
await run_cli(import.meta.url, (invocation) =>
  pull_request_program(invocation, options),
);
