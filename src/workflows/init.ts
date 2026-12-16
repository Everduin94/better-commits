import { basename, join } from "node:path";
import { Effect } from "effect";
import color from "picocolors";
import { DEFAULT_CONFIG_TEMPLATE } from "../default-config-template";
import { locate_repo } from "../git";
import type { RepoContext } from "../model";
import { Files } from "../services/files";
import { Cancelled, Terminal } from "../services/terminal";
import { CONFIG_FILE_NAME, find_config } from "./setup";

export const init_config = Effect.fnUntraced(
  function* (invocation: RepoContext) {
    const terminal = yield* Terminal;
    const files = yield* Files;
    yield* terminal.banner(" better-commits-init ");
    const repo = yield* locate_repo(invocation);
    const existing = yield* find_config(repo.cwd);
    if (existing) {
      const overwrite = yield* terminal.confirm(
        `${basename(existing)} already exists. Replace with default ${CONFIG_FILE_NAME}?`,
      );
      if (!overwrite) return yield* new Cancelled();
    }

    yield* files.write_text(
      join(repo.cwd, CONFIG_FILE_NAME),
      DEFAULT_CONFIG_TEMPLATE,
    );
    yield* terminal.log(
      "success",
      color.green(`Successfully created ${CONFIG_FILE_NAME}`),
    );
    yield* terminal.log(
      "outro",
      `Run ${color.bgBlack(color.white("better-commits"))} to start the CLI`,
    );
  },
  Effect.catchTag("Cancelled", () =>
    Effect.flatMap(Terminal, (terminal) => terminal.log("outro", "Cancelled")),
  ),
);
