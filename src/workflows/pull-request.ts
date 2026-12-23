import { Effect } from "effect";
import type { ConfigData, RepoContext, RunMode } from "../model";
import { pr_error } from "../pull-request-error";
import { Files } from "../services/files";
import { Terminal } from "../services/terminal";
import type { PrOptions } from "../utils/pr/options";
import type { PrResult } from "../utils/pr/output";
import { select_template, template_reason } from "../utils/pr/selection";
import { pr_context } from "./pr-context";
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
  const result: PrResult = {
    kind: "plan",
    template: selected.path,
    template_source: selected.source,
    title,
    body: template,
    ready: true,
    warnings,
    created: false,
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
    `${type}; ${template_reason(selected, state.type)}${range}${warnings.length ? `; ${warnings.join(" ")}` : ""}`,
  );
  if (!mode.json)
    yield* terminal.note(`${title}\n\n${result.body}`, "PR Preview");
  return { state, result };
});
