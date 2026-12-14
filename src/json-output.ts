import { JsonPayload } from "./utils/json-payload";

/** The entry point owns the only JSON write, after the operation has settled. */
export async function run_json(
  run: () => Promise<JsonPayload>,
  failure: (message: string) => JsonPayload,
): Promise<void> {
  let payload: JsonPayload;
  try {
    payload = await run();
  } catch (error) {
    payload = failure(error_message(error));
  }

  // stdout can be asynchronous when piped. process.exit() can cut off the JSON.
  process.exitCode = payload.ok ? 0 : 1;
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
}

export function reject_interactive_json(interactive_requested: boolean): void {
  if (interactive_requested) {
    throw new Error("--json implies --no-interactive. Drop --interactive.");
  }
}

export function error_message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
