import { Effect } from "effect";
import type { ActionError } from "../errors";

export type ActionOutcome<Result> = {
  result?: Partial<Result>;
  error?: ActionError;
};

export type CommandOutcome<State, Result> = ActionOutcome<Result> & {
  state: State;
};

/** After planning, an expected failure must not erase the plan or a completed mutation. */
export function with_result<Result, E, R>(
  result: Result,
  action: Effect.Effect<void, E, R>,
): Effect.Effect<{ result: Result; error?: E }, never, R> {
  return action.pipe(
    Effect.match({
      onSuccess: () => ({ result }),
      onFailure: (error) => ({ result, error }),
    }),
  );
}
