#! /usr/bin/env node

import { parse_branch_runtime_flags } from "./branch-args";
import { format_branch_help } from "./branch-help";
import { command_program } from "./cli/command";
import { run_cli } from "./cli/run";
import { build_branch_payload } from "./utils/json-payload";
import { run_branch } from "./workflows/branch";
import { discover_commit_handoff } from "./workflows/commit-handoff";

const flags = parse_branch_runtime_flags(process.argv.slice(2));
await run_cli(import.meta.url, (invocation) =>
  command_program(invocation, flags, flags.branch_state, {
    name: " better-branch ",
    help: format_branch_help,
    payload: build_branch_payload,
    run: run_branch,
    handoff: discover_commit_handoff,
  }),
);
