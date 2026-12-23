import { Effect } from "effect";
import type { ConfigData, RepoContext, RunMode } from "../model";
import { pr_error } from "../pull-request-error";
import { Files } from "../services/files";
import { GitHub } from "../services/github";
import { Cancelled, Terminal } from "../services/terminal";
import { display_text } from "../utils/pr/help";
import type { PrOptions } from "../utils/pr/options";
import type { PrResult } from "../utils/pr/output";
import {
  build_gh_argv,
  format_pr_preview,
  format_pr_rerun,
} from "../utils/pr/request";
import { select_template, template_reason } from "../utils/pr/selection";
import { with_result } from "./outcome";
import { pr_context, remote_branch_warning } from "./pr-context";
import { discover_pr_templates } from "./pr-templates";

export const run_pull_request = Effect.fnUntraced(function* (
  repo: RepoContext,
  config: ConfigData,
  options: PrOptions,
  mode: RunMode,
) {
  const { state, title, body, warnings } = yield* pr_context(
    repo,
    config,
    options,
  );
  if (mode.interactive) {
    const warning = yield* remote_branch_warning(repo, state.head);
    if (warning) warnings.push(warning);
  }
  const templates = yield* discover_pr_templates(repo.cwd);
  const selected = select_template(
    templates,
    state.type,
    config.pull_request.templates,
    options.values.get("template"),
  );
  if ("error" in selected)
    return yield* pr_error("TEMPLATE_INVALID", selected.error);
  const files = yield* Files;
  const template =
    selected.path === null
      ? body
      : yield* files
          .read_template(repo.cwd, selected.path)
          .pipe(
            Effect.mapError((error) =>
              pr_error(
                "TEMPLATE_INVALID",
                `Could not read ${error.path}: ${error.message}`,
              ),
            ),
          );
  const request = {
    title,
    head: state.head,
    base: state.base,
    repo: options.values.get("repo"),
    draft:
      options.flags.has("draft") ||
      (!options.flags.has("no-draft") && config.pull_request.draft === true),
  };
  const argv = build_gh_argv(request);
  const result: PrResult = {
    kind: mode.dry_run ? "plan" : "create",
    template: selected.path,
    template_source: selected.source,
    title,
    body: template,
    ready: true,
    warnings,
    gh_argv: argv,
    gh_cwd: repo.cwd,
    created: false,
    url: null,
    number: null,
  };
  const terminal = yield* Terminal;
  const type = state.type
    ? `Type ${state.type} (${state.type_source})`
    : "No type inferred";
  const compare = state.compare;
  const count = compare?.commit_count;
  const range =
    compare && count != null
      ? `; ${count} ${count === 1 ? "commit" : "commits"} since ${compare.ref}`
      : "";
  yield* terminal.log(
    "info",
    display_text(
      `${type}; ${template_reason(selected, state.type)}${range}${warnings.length ? `; ${warnings.join(" ")}` : ""}`,
    ),
  );
  if (mode.interactive || (mode.dry_run && !mode.json))
    yield* terminal.note(
      format_pr_preview(request, selected.path, template),
      "PR Preview",
    );
  if (mode.dry_run) return { state, result };
  if (
    mode.interactive &&
    !(yield* terminal.confirm("Create pull request?", false))
  ) {
    yield* terminal.log("info", "Exiting without a pull request");
    return yield* new Cancelled();
  }
  const outcome = yield* with_result(
    result,
    create_pr(result, repo.cwd, argv, template),
  );
  if (mode.interactive && outcome.error) {
    const rerun = format_pr_rerun(request, state.type, selected.path);
    yield* terminal.diagnostic(
      `\nTo rerun after checking GitHub:\n${display_text(rerun)}\n`,
    );
  }
  return { state, ...outcome };
});

const GH_FAILURE_HINT =
  "Push the head branch first if needed. Check for an existing PR before retrying.";

const create_pr = Effect.fnUntraced(function* (
  result: PrResult,
  cwd: string,
  argv: string[],
  body: string,
) {
  const github = yield* GitHub;
  const terminal = yield* Terminal;
  result.created = null;
  const output = yield* github
    .create(cwd, argv.slice(1), body)
    .pipe(
      Effect.mapError((error) =>
        pr_error(
          "GH_FAILED",
          `Could not run gh: ${error.message}. ${GH_FAILURE_HINT}`,
        ),
      ),
    );
  const stdout = output.stdout_truncated
    ? output.stdout.slice(0, output.stdout.lastIndexOf("\n") + 1)
    : output.stdout;
  for (const line of stdout.split(/\r?\n/)) {
    const url = line.trim();
    const match =
      /^https?:\/\/[a-z\d.-]+(?::\d+)?\/[\w.-]+\/[\w.-]+\/pull\/([1-9]\d*)$/i.exec(
        url,
      );
    const number = Number(match?.[1]);
    if (!Number.isSafeInteger(number)) continue;
    result.created = true;
    result.url = url;
    result.number = number;
    break;
  }
  if (output.stderr) yield* terminal.diagnostic(display_text(output.stderr));
  if (output.stderr_truncated)
    yield* terminal.log("warn", "gh stderr exceeded 1 MiB and was truncated.");
  if (output.status !== 0) {
    const detail =
      output.stderr.trim() ||
      (output.signal
        ? `terminated by ${output.signal}`
        : `exit status ${output.status}`);
    return yield* pr_error(
      "GH_FAILED",
      `gh pr create failed: ${detail}\n${GH_FAILURE_HINT}`,
    );
  }
  if (!result.url)
    return yield* pr_error(
      "GH_RESULT_UNKNOWN",
      "gh exited successfully without a PR URL. Check for an existing PR before retrying.",
    );
  yield* terminal.log("success", result.url);
});
