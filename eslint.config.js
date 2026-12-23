import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";

const nodeIO = [
  "child_process",
  "fs",
  "fs/**",
  "process",
  "os",
  "readline",
  "readline/**",
  "stream",
  "stream/**",
].flatMap((name) => [name, `node:${name}`]);
const runners = [
  "runPromise",
  "runPromiseExit",
  "runPromiseWith",
  "runPromiseExitWith",
  "runSync",
  "runSyncExit",
  "runSyncWith",
  "runSyncExitWith",
  "runFork",
  "runForkWith",
  "runCallback",
  "runCallbackWith",
];
const boundaryMessage =
  "Provide services and execute Effects only in src/cli/run.ts (or a test).";
const ioMessage = "Put Node I/O and terminal writes in a service adapter.";

export default ts.config(
  {
    ignores: [
      "dist/",
      "node_modules/",
      "coverage/",
      "tools/oxlint/",
      // Vendored/build output is not ours to lint.
      "package-lock.json",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrors: "none",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    files: [
      "src/workflows/**/*.ts",
      "src/prompts/**/*.ts",
      "src/cli/*command.ts",
      "src/git.ts",
      "src/branch-hooks.ts",
    ],
    ignores: ["**/*.test.ts", "src/prompts/autocomplete-multiselect.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "effect",
              importNames: ["ManagedRuntime", "Runtime"],
              message: boundaryMessage,
            },
            {
              name: "effect/Effect",
              importNames: runners,
              message: boundaryMessage,
            },
          ],
          patterns: [
            {
              group: [...nodeIO, "@clack/prompts", "@clack/core", "**/log"],
              message: ioMessage,
            },
            {
              group: [
                "effect/ManagedRuntime",
                "effect/Runtime",
                "@effect/platform-node/NodeRuntime",
                "**/cli/run",
                "./run",
              ],
              message: boundaryMessage,
            },
          ],
        },
      ],
      "no-restricted-globals": [
        "error",
        {
          name: "process",
          message: "Pass cwd and flags explicitly; use services for I/O.",
        },
        { name: "console", message: ioMessage },
      ],
      "no-restricted-properties": [
        "error",
        ...runners.map((property) => ({
          // Match the runner member regardless of how its module was imported.
          property,
          message: boundaryMessage,
        })),
      ],
    },
  },
  {
    files: ["src/utils/**/*.ts", "src/help.ts", "src/branch-help.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "effect",
                "effect/**",
                ...nodeIO,
                "**/services/**",
                "**/log",
              ],
              message: "Keep deterministic formatting and parsing pure.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", "process", "console"],
    },
  },
  // The tests and their mocks hold no `any`: a mock describes the shape it stands in for. A new
  // one fails here rather than joining a warning list nobody reads.
  {
    files: ["src/**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
);
