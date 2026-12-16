import { parse } from "@bomb.sh/args";
import { InferOutput } from "valibot";
import { CommitState } from "./valibot-state";
import {
  BOOLEAN_FLAGS,
  GIT_OPTIONS,
  get_git_options,
  type CommandFlags,
} from "./cli/options";

type CommitStateRuntime = InferOutput<typeof CommitState>;

type ParsedRuntimeFlags = CommandFlags & {
  git_args: string;
  no_interactive: boolean;
  commit_state: Partial<CommitStateRuntime>;
};

const COMMIT_OPTIONS = [
  "type",
  "scope",
  "title",
  "body",
  "ticket",
  "closes",
  "trailer",
  "breaking-title",
  "breaking-body",
  "deprecates-title",
  "deprecates-body",
  "custom-footer",
] as const;

export function parse_runtime_flags(argv: string[]): ParsedRuntimeFlags {
  const parsed = parse(argv, {
    alias: { h: "help", v: "version" },
    boolean: BOOLEAN_FLAGS,
    string: [...COMMIT_OPTIONS, ...GIT_OPTIONS],
  });

  const commit_state: Partial<CommitStateRuntime> = {};
  COMMIT_OPTIONS.forEach((value) => {
    const cli_value = parsed[value];
    const normalized_value = normalize_commit_flag(value, cli_value);
    if (normalized_value !== undefined) {
      const str = value.replace("-", "_") as keyof CommitStateRuntime;
      commit_state[str] = normalized_value;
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
    no_interactive: parsed.interactive === false,
    dry_run: parsed["dry-run"] === true,
    json: parsed["json"] === true,
    commit_state,
  };
}

function normalize_commit_flag(
  option: (typeof COMMIT_OPTIONS)[number],
  value: string | undefined,
): string | undefined {
  if (value === undefined) return undefined;
  if (option !== "closes") return value;

  const normalized = value.trim().toLowerCase();
  if (normalized === "false") {
    return undefined;
  }

  if (value === "" || normalized) {
    return "Closes:";
  }

  return undefined;
}
