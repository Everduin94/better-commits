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
export function with_result<Result, R>(
  result: Partial<Result>,
  action: Effect.Effect<void, ActionError, R>,
): Effect.Effect<ActionOutcome<Result>, never, R> {
  return action.pipe(
    Effect.match({
      onSuccess: (): ActionOutcome<Result> => ({ result }),
      onFailure: (error): ActionOutcome<Result> => ({ result, error }),
    }),
  );
}
