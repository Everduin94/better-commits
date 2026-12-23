import { Context, Effect, Layer } from "effect";
import { run_process, type CommandError, type CommandOutput } from "./commands";

export class GitHub extends Context.Service<
  GitHub,
  {
    create(
      cwd: string,
      args: readonly string[],
      body: string,
    ): Effect.Effect<CommandOutput, CommandError>;
  }
>()("better-commits/services/GitHub") {
  static readonly layer = Layer.succeed(GitHub, {
    create: (cwd, args, body) =>
      Effect.suspend(() =>
        run_process(
          "gh",
          args,
          {
            cwd,
            stdio: ["pipe", "pipe", "pipe"],
            env: {
              ...process.env,
              GH_PROMPT_DISABLED: "1",
              GH_NO_UPDATE_NOTIFIER: "1",
              GH_NO_EXTENSION_UPDATE_NOTIFIER: "1",
            },
          },
          body,
        ),
      ),
  });
}
