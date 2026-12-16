# Oxlint rules

The root `.oxlintrc.jsonc` and the JavaScript plugins were sourced from [HumanLayer at `08f6748f`](https://github.com/humanlayer/humanlayer/tree/08f6748f390ce95281da36eb2e568ae04f55b09f). The config was adapted for this CLI: HumanLayer-only paths, React rules, and a TanStack exception were omitted. The general TypeScript, Effect, Vitest, anti-slop, and automation rules remain enabled as in the upstream config. The copied plugin files are unchanged.

`npm run lint:oxlint` uses the Effect-patched Oxlint launcher for type-aware rules without patching `node_modules` on install. Keep the pinned versions compatible with the support table in `node_modules/@effect/tsgo/README.md` when upgrading. The tools in this folder are development-only and aren't included in the published CLI.

Upstream Apache 2.0 attribution and license: [`NOTICE`](NOTICE), [`LICENSE-Apache-2.0`](LICENSE-Apache-2.0). The anti-slop plugin retains its own [MIT license](anti-slop/LICENSE).
