import { parse } from "@bomb.sh/args";
import { InferOutput } from "valibot";
import { BranchState } from "./valibot-state";
import {
  BOOLEAN_FLAGS,
  GIT_OPTIONS,
  get_git_options,
  type CommandFlags,
} from "./cli/options";

type BranchStateRuntime = InferOutput<typeof BranchState>;

type ParsedRuntimeFlags = CommandFlags & {
  git_args: string;
  no_interactive: boolean;
  branch_state: Partial<BranchStateRuntime>;
};

const BRANCH_OPTIONS = [
  "user",
  "type",
  "scope",
  "description",
  "ticket",
  "branch-version",
  "checkout",
] as const;

export function parse_branch_runtime_flags(argv: string[]): ParsedRuntimeFlags {
  const parsed = parse(argv, {
    alias: { h: "help", v: "version" },
    boolean: BOOLEAN_FLAGS,
    string: [...BRANCH_OPTIONS, ...GIT_OPTIONS],
  });

  const branch_state: Partial<BranchStateRuntime> = {};
  BRANCH_OPTIONS.forEach((value) => {
    const cli_value = parsed[value];
    if (cli_value) {
      const str = (
        value === "branch-version" ? "version" : value.replace("-", "_")
      ) as keyof BranchStateRuntime;
      if (str === "checkout")
        branch_state[str] =
          (cli_value as "worktree" | "branch" | undefined) ?? "branch";
      else if (str === "description")
        branch_state[str] = cli_value.replace(/\s+/g, "-").toLowerCase();
      else branch_state[str] = cli_value;
    }
  });

  const git_options = get_git_options(parsed["git-dir"], parsed["work-tree"]);

  return {
    help: parsed["help"] === true,
    version: parsed["version"] === true,
    git_args: git_options.join(" "),
    git_options,
    interactive: parsed.interactive !== false && parsed.json !== true,
    interactive_requested: parsed["interactive"] === true,
    no_interactive: parsed["interactive"] === false,
    dry_run: parsed["dry-run"] === true,
    json: parsed["json"] === true,
    branch_state: branch_state,
  };
}
