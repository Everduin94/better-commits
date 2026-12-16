import { Effect } from "effect";
import { PromptCache } from "../services/prompt-cache";
import { Terminal } from "../services/terminal";

function cache_warning(key: string) {
  return `Could not access ${key} from cache. Check that the cache directory (defaults to "~/.config", or "$XDG_CONFIG_HOME" if set) exists. Set "cache_last_value" to false to disable.`;
}

export const get_cached = Effect.fnUntraced(function* (
  enabled: boolean,
  key: string,
) {
  if (!enabled) return "";
  const cache = yield* PromptCache;
  const terminal = yield* Terminal;
  const value = yield* cache
    .get(key)
    .pipe(
      Effect.catchTag("CacheError", () =>
        terminal.log("warn", cache_warning(key)),
      ),
    );
  return value ?? "";
});

export const set_cached = Effect.fnUntraced(function* (
  enabled: boolean,
  key: string,
  value: string,
) {
  if (!enabled) return;
  const cache = yield* PromptCache;
  const terminal = yield* Terminal;
  yield* cache
    .set(key, value)
    .pipe(
      Effect.catchTag("CacheError", () =>
        terminal.log("warn", cache_warning(key)),
      ),
    );
});
