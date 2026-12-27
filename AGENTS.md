# gigbag.js

What the kit holds, and how apps install it: README.md.

- `dist/` is committed: apps do not build the kit on install, and Node cannot load TypeScript from `node_modules` when Vite loads `vite.config.ts`. Run `bun run build` before each commit; `src/dist.test.ts` fails when `dist/` is stale.
- Commands: `bun test`, `bun run typecheck`, `bun run lint`, `bun run build`, and `bun fmt` (the [fmt] section in bunfig.toml; `bun fmt --check` must pass before each commit). `prebuild`, `pretypecheck` and `prelint` run `effect-tsgo patch` before their tool, so the kit's `tsc` and `oxlint` are patched whenever the kit runs them. The patch is idempotent. It is not a lifecycle script: an app that installs the kit would see one as blocked. `bun run e2e` tests the click module in Chromium through a fake mic, and `bun run e2e:player` tests that playback renders only the seek bar; both need /usr/bin/chromium or CHROMIUM=<path>. Run the first after changing src/click/ and the second after changing src/player/.

# Patches

`patches/alphatab-<version>.patch` is the one patch of `@coderline/alphatab` for every app. bun applies a patch during install and a container build sees only the app's folder, so each app keeps a copy: run `bunx gigbag patch` in the app to write `patches/@coderline%2Falphatab@<version>.patch`, set `patchedDependencies`, and pin alphaTab to that version. `bunx gigbag patch --check` exits 1 when the copy has drifted.

The patch holds: lyric skipping past tied notes and the GP5 percussion fallback (from setlist), pointer events and tempo after a seek in the sequencer (from dfg.rocks), and suppressing post-render cursor scrolling when paused in `AlphaTabApiBase`. It fails on any other alphaTab version: port the hunks to the new `dist` (whitespace and quote style differ between releases) and rename the file.

The kit applies the same patch to its own alphaTab (`patchedDependencies` in package.json): the chart tests read lyrics from scores and rely on the tied-note fix.

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.
