import { Effect } from "effect";
import type { ConfigData, RepoContext, RunMode } from "../model";
import {
  prompt_pr_fields,
  prompt_pr_title,
  select_pr_template,
} from "../prompts/pr-fields";
import { pr_error } from "../pull-request-error";
import { Files } from "../services/files";
import { GitHub } from "../services/github";
import { Cancelled, Terminal } from "../services/terminal";
import type { CommitInput } from "../utils/pr/commit-input";
import {
  display_text,
  format_pr_fields,
  format_pr_inference,
} from "../utils/pr/help";
import type { PrOptions } from "../utils/pr/options";
import type { PrResult } from "../utils/pr/output";
import {
  build_gh_argv,
  format_pr_preview,
  format_pr_rerun,
} from "../utils/pr/request";
import { select_template } from "../utils/pr/selection";
import {
  apply_field_flags,
  parse_template,
  rerun_field_flags,
} from "../utils/pr/template";
import { with_result } from "./outcome";
import { pr_context, remote_branch_warning } from "./pr-context";
import { discover_pr_templates } from "./pr-templates";

export const run_pull_request = Effect.fnUntraced(function* (
  repo: RepoContext,
  config: ConfigData,
  options: PrOptions,
  mode: RunMode,
  input: CommitInput | undefined,
  initial_warnings: string[],
) {
  const {
    state,
    title: suggested_title,
    builtins,
    warnings,
  } = yield* pr_context(repo, config, options, input);
  warnings.unshift(...initial_warnings);
  if (mode.interactive) {
    const warning = yield* remote_branch_warning(repo, state.head);
    if (warning) warnings.push(warning);
  }
  const templates = yield* discover_pr_templates(repo.cwd);
  const preferred = select_template(
    templates,
    state.type,
    config.pull_request.templates,
    options.values.get("template"),
  );
  if ("error" in preferred)
    return yield* pr_error("TEMPLATE_INVALID", preferred.error);
  const terminal = yield* Terminal;
  const describe = options.flags.has("describe");
  const paths = templates.map(({ path }) => path);
  const can_pick =
    mode.interactive &&
    (preferred.source === "default" || preferred.source === "none") &&
    paths.length > 1 &&
    !options.fields.size;
  if (can_pick)
    yield* terminal.log(
      "info",
      format_pr_inference(state, preferred, warnings),
    );
  const selected = can_pick
    ? yield* select_pr_template(paths, preferred)
    : preferred;
  const files = yield* Files;
  const template =
    selected.path === null
      ? "{{body?}}"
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
  const parsed = parse_template(template, builtins);
  if ("error" in parsed)
    return yield* pr_error(
      "TEMPLATE_INVALID",
      `${selected.path ?? "Built-in template"}: ${parsed.error}`,
    );
  warnings.push(...parsed.warnings);
  if (can_pick) {
    for (const warning of parsed.warnings)
      yield* terminal.log("warn", display_text(warning));
  } else if (!describe)
    yield* terminal.log("info", format_pr_inference(state, selected, warnings));
  const fields = parsed.fields;
  const issue = apply_field_flags(fields, options.fields);
  if (issue) return yield* pr_error("INVALID_ARGUMENT", issue);
  const title =
    mode.interactive && !options.values.has("title")
      ? yield* prompt_pr_title(suggested_title)
      : suggested_title;
  if (mode.interactive) yield* prompt_pr_fields(fields);
  const missing_fields = fields.filter(
    (field) => field.required && !field.value?.trim(),
  );
  const missing = missing_fields.map(({ name }) => name);
  const ready = missing.length === 0;
  state.values = Object.fromEntries(
    fields.map(({ name, value }) => [name, value]),
  );
  const body = parsed.render(fields);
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
    kind: describe ? "describe" : mode.dry_run ? "plan" : "create",
    template: selected.path,
    template_source: selected.source,
    title,
    body: describe ? null : body,
    fields,
    missing,
    ready,
    warnings,
    gh_argv: !describe && ready ? argv : null,
    gh_cwd: describe ? null : repo.cwd,
    created: false,
    url: null,
    number: null,
  };
  if (describe) {
    result.templates = paths;
    if (!mode.json) {
      yield* terminal.note(format_pr_fields(result), "PR template fields");
      for (const warning of warnings)
        yield* terminal.log("warn", display_text(warning));
    }
    return { state, result };
  }
  if (mode.interactive || (mode.dry_run && !mode.json))
    yield* terminal.note(
      format_pr_preview(request, selected.path, body),
      "PR Preview",
    );
  const missing_message = `Missing required fields: ${missing_fields.map(({ flag }) => flag).join(", ")}. See --describe.`;
  if (mode.dry_run) {
    if (!ready && !mode.json) yield* terminal.log("warn", missing_message);
    return { state, result };
  }
  if (!ready)
    return {
      state,
      result,
      error: pr_error("MISSING_VARIABLES", missing_message),
    };
  if (
    mode.interactive &&
    !(yield* terminal.confirm("Create pull request?", false))
  ) {
    yield* terminal.log("info", "Exiting without a pull request");
    return yield* new Cancelled();
  }
  const outcome = yield* with_result(
    result,
    create_pr(result, repo.cwd, argv, body),
  );
  if (mode.interactive && outcome.error) {
    const rerun = format_pr_rerun(
      request,
      state.type,
      selected.path,
      rerun_field_flags(fields),
    );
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
