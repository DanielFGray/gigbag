# gigbag.js

What the kit holds, and how apps install it: README.md.

- `dist/` is committed: apps do not build the kit on install, and Node cannot load TypeScript from `node_modules` when Vite loads `vite.config.ts`. Run `bun run build` before each commit; `src/dist.test.ts` fails when `dist/` is stale.
- Commands: `bun test`, `bun run typecheck`, `bun run lint`, `bun run build`, and `bun fmt` (the [fmt] section in bunfig.toml; `bun fmt --check` must pass before each commit). `prebuild`, `pretypecheck` and `prelint` run `effect-tsgo patch` before their tool, so the kit's `tsc` and `oxlint` are patched whenever the kit runs them. The patch is idempotent. It is not a lifecycle script: an app that installs the kit would see one as blocked. `bun run e2e` tests the click module in Chromium through a fake mic, and `bun run e2e:player` tests that playback renders only the seek bar; both need /usr/bin/chromium or CHROMIUM=<path>. Run the first after changing src/click/ and the second after changing src/player/.

# The alphaTab fork

alphaTab's customizations live in the fork at github.com/DanielFGray/alphaTab, not in a patch. Branch `dfg/<upstream>` ports them as source commits on the upstream's tag; release tag `v<upstream>-dfg.<n>` carries the built tarball (`npm pack` of `packages/alphatab`, vite, JS only). The kit and the apps depend on that tarball's URL. `@coderline/alphatab` keeps its name, so app imports and the kit's `ALPHATAB_PACKAGE` stay valid, and the changed files stay MPL-2.0. Publishing (a push to the fork, a release) needs the owner's OK each time.

A new port round: branch or extend `dfg/<upstream>`, commit the port in source, bump `packages/alphatab`'s version to `<upstream>-dfg.<n>`, build, `npm pack`, and create the release. Ask the owner before it pushes.

# Learning more about Effect

This repository uses the Effect Typescript library.

Before writing any Effect code, first read `node_modules/effect/AGENTS.md`
**completely**, and follow the links in the file when required.

If you need to learn more about particular Effect apis and concepts that the
guide doesn't cover, search through the source code in `node_modules/effect/src`.
