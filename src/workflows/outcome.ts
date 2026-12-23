import { Effect } from "effect";
import { error_message, type ActionError } from "../errors";
import { failed_handoff, type Handoff } from "../utils/handoff";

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

/** A handoff only describes the next command; it never fails this one. */
export function isolate_handoff(command: Handoff["command"]) {
  return <E extends { readonly message: string }, R>(
    discover: Effect.Effect<Handoff, E, R>,
  ): Effect.Effect<Handoff, never, R> =>
    discover.pipe(
      Effect.catch((error) =>
        Effect.succeed(failed_handoff(command, error.message)),
      ),
      Effect.catchDefect((defect) =>
        Effect.succeed(failed_handoff(command, error_message(defect))),
      ),
    );
}
