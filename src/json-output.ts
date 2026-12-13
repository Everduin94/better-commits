import { JsonPayload } from "./utils/json-payload";

let json_mode = false;

export function is_json_mode(): boolean {
  return json_mode;
}

/**
 * `--json` reserves stdout for exactly one JSON document, so nothing else may
 * write to it. Prompt flows are never started in json mode, and the human
 * lines shared with the prompt flows go through `log.ts`, which sends them to
 * stderr instead.
 */
export function enable_json_mode(): void {
  json_mode = true;
}

export function emit_json(payload: JsonPayload): void {
  if (!json_mode) return;
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

export function exit_with_json(payload: JsonPayload, code: number): never {
  emit_json(payload);
  process.exit(code);
}

/* Tests need the mode off again: it is process-wide by design. */
export function reset_json_mode_for_tests(): void {
  json_mode = false;
}
