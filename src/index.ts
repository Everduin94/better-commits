#! /usr/bin/env node

import { parse_runtime_flags } from "./args";
import { command_program } from "./cli/command";
import { run_cli } from "./cli/run";
import { format_help } from "./help";
import { build_commit_payload } from "./utils/json-payload";
import { run_commit } from "./workflows/commit";
import { discover_pr_handoff } from "./workflows/pr-handoff";

const flags = parse_runtime_flags(process.argv.slice(2));
await run_cli(import.meta.url, (invocation) =>
  command_program(invocation, flags, flags.commit_state, {
    name: " better-commits ",
    help: format_help,
    payload: build_commit_payload,
    run: run_commit,
    handoff: discover_pr_handoff,
  }),
);
