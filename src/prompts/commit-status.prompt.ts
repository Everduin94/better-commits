import { Effect } from "effect";
import color from "picocolors";
import {
  ensure_staged_changes,
  git_add,
  git_status,
  type StatusFile,
} from "../git";
import type { ConfigData, RepoContext } from "../model";
import { Terminal } from "../services/terminal";
import { a_for_all_message } from "../utils/messages";

export const prompt_commit_status = Effect.fnUntraced(function* (
  config: ConfigData,
  repo: RepoContext,
) {
  if (!config.check_status) return;
  const terminal = yield* Terminal;
  const status = yield* git_status(repo);
  yield* terminal.log(
    "step",
    color.black(color.bgGreen(" Checking Git Status ")),
  );
  yield* terminal.log(
    "success",
    "Changes to be committed:\n" +
      color.green(status.index.map(file_label).join("\n")),
  );

  if (status.work_tree.length) {
    yield* terminal.log(
      "error",
      "Changes not staged for commit:\n" +
        color.red(status.work_tree.map(file_label).join("\n")),
    );
    const message = "Some files have not been staged, add them now?";
    const selected = yield* terminal.multiselect(
      {
        message: config.check_status_autocomplete
          ? message
          : a_for_all_message(message),
        options: status.work_tree.map((file) => ({
          value: file.path,
          label: file_label(file),
        })),
        required: false,
      },
      config.check_status_autocomplete,
    );
    const paths = new Set(selected);
    // Only stage paths from the displayed porcelain snapshot.
    yield* git_add(
      repo,
      status.work_tree.filter((file) => paths.has(file.path)),
    );
  }

  yield* ensure_staged_changes(repo);
});

function file_label(file: StatusFile): string {
  const target = display_path(file.path);
  return file.renamed_from
    ? `${display_path(file.renamed_from)} -> ${target}`
    : target;
}

function display_path(path: string): string {
  // Keep filename control characters out of the terminal; only argv uses raw paths.
  if (!/\p{Cc}/u.test(path)) return path;
  return JSON.stringify(path).replace(
    /\p{Cc}/gu,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}
