# Better Commits CLI

- Before changing Effect code, read [Effect's installed AGENTS.md](node_modules/effect/AGENTS.md) and its `ai-docs` examples. This repo uses Effect v4. See [the migration notes](docs/effect-migration.md) for CLI compatibility and validation.
- `src/index.ts`, `src/branch.ts`, and `src/init.ts` parse argv and invoke `src/cli/run.ts`. That is the only production Effect runner. It provides the live layers once, drains output, and sets the exit status. `--json` stdout is one v1 document; help is text. Clack, hook output and diagnostics go to stderr.
- `src/workflows/` and `src/prompts/` compose lazy Effects. Pass config, mode and repository context explicitly. Do not import Node I/O/Clack directly, run Effects inside workflows, or change process cwd. Use `src/services/` for live adapters; keep argument parsing, inference and formatters in plain TypeScript. Valibot owns the existing config/input schemas.
- Use `Context.Service` with a `Layer`, `Effect.fnUntraced` (or named `Effect.fn` where useful), and typed `Schema.TaggedError`s for expected failures. Use `catchTag` only for intentional recovery. In a generator use `return yield*` to stop on failure. A Clack cancellation stops the workflow before later steps. Do not retry mutations.
- Use the same checkout/commit action for human and JSON mode. Carry `RepoContext` through Git calls and pass the new worktree cwd to its post-hook. Use literal argv for Git; shell source belongs only to trusted configured commands or the fixed human commit shell trampoline. Keep outcome fields after a successful mutation even when a later step fails (`with_result` in `src/workflows/outcome.ts`).

## Extending and testing the pattern

`ensure_staged_changes` in `src/git.ts` checks the index with `git diff --cached --quiet --ignore-submodules=none`. Git exit `1` means changes; `0` is the expected no-changes error; other statuses or launch errors are different failures. Both commit modes use it. The test replaces the Git layer, not `child_process`:

```ts
const fake = fake_services();
fake.git.mockReturnValue(Effect.succeed(git_output(1)));
await expect(fake.run(ensure_staged_changes(repo))).resolves.toBeUndefined();
expect(fake.git).toHaveBeenCalledExactlyOnceWith(repo, [
  "diff",
  "--cached",
  "--quiet",
  "--ignore-submodules=none",
]);
```

Use [`fake_services`](src/test/fake-services.ts) for workflow tests. Keep real CLI subprocess tests for stdio, argv, Git hooks, and the filesystem. Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run lint:eslint`, `npm run lint:oxlint`, `npm run knip`, and `npm run build` before shipping. The pinned Oxlint wrapper runs the Effect-aware rules; ESLint guards the I/O and execution boundaries.
