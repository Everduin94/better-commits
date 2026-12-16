import { Schema } from "effect";

/** An expected user-facing failure. Human exit conventions predate JSON v1. */
export class ActionError extends Schema.TaggedError<
  ActionError,
  { readonly brand: unique symbol }
>()("ActionError", {
  message: Schema.String,
  human_exit_code: Schema.Int,
}) {}

export function action_error(
  message: string,
  human_exit_code = 1,
): ActionError {
  return new ActionError({ message, human_exit_code });
}

export function error_message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
