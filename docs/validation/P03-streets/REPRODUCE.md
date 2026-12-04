# Reproduce the P03 street survey

This is an offline synthetic experiment. Do not configure an account, provision Jellyfin, or run `:real` or upgrade commands. The archived [field notebook](survey/index.html) opens as a regular file with its relative assets. The separate live Workshop builds its own plan in RAM. Neither is an installed Jelly Town client.

## Measured inputs and environment

- Protocol: `aaf3abe56fec1f766323689f056a4a94ec889fca`; qualifying source: **`18f2dae39211fab3b6b3196b245f02fbf278dfe2`**. The report commit promotes measurements, not new layout rules. [Versions and checksums](run.json).
- Debian 12 amd64; Node 24.22.3 (native TS stripping), npm 11.19.1, TypeScript 7.0.2, Vite 8.4.0, Vitest 5.1.2, Playwright 1.65.1, Three.js 0.187.0. Chromium 156.0.8078.108, ANGLE Vulkan SwiftShader (Subzero), system fonts (DejaVu Sans). Use the lockfile. Dependency installation may require the registry; capture needs no external network. A fresh locked offline install and repeat capture passed on the named runner.
- Fixed synthetic rows and edit pairs: [`apps/workshop/fixtures/streets.ts`](../../../apps/workshop/fixtures/streets.ts). All media identities are `(p03-studio, film-NNN)`. The 20 original poster illustrations come from the accepted P02 fixtures. The restricted snapshot is an explicit input (35 rows absent), not a model of server-side authorisation. All fixture and art bytes are public test data. The same PNG may serve several films; an URL alone is not their identity.
- `lantern-lane-1`, integer cm in right-handed X east, Y up, Z south. Slot IDs describe places; full JSON-encoded pairs of opaque IDs describe movies. Group order is Crime, Science Fiction, Horror, Romance, Action, Mixed; order compatible collections by non-locale string comparison, then full keys. Groups reserve opposing pairs on flat four-column blocks. Plot width comes from an independent named FNV-1a choice, not catalogue cardinality. Connector surfaces bend/grade between terraces. P02's `picture-houses-1`, `cinema-cm-1` and `print-ink-2` remain unchanged in output.

## Commands, from a clean checkout

```sh
npm ci
ulimit -c 0
npm run typecheck
npm test
npm run test:p03
npm run test:p03:survey
npm run test:p03:regressions
```

1. **Node** (`test:p03:node`): run both planner interfaces, the independent geometry/graph oracle, permutations, signed overlap queries and edit controls. Preserve the complete [plan files](plans/) and [per-key building inventory](node.json) under `dist/p03-run/`. SHA-256 for a semantic plan or building means compact `JSON.stringify` bytes without the file's trailing newline. For buildings, the combined hash is over the sorted array of `[fullKey, descriptorHash]` pairs.
2. **Build** (`build:street-workshop`): build the isolated static entry to `dist/street-workshop/` with `publicDir: false`. `street.html` and `index.html` are byte-identical aliases. The [module inventory](build-graph.json) includes P02 forms and Three.js but excludes the SDK, playback, lab, tests and production entries. The production validation entries reject generator, renderer and Workshop imports.
3. **Browser** (`test:p03:browser`): audit the built entry, not a dev server. Start a temporary loopback-only listener and private Chromium profile, instrument storage/contexts **before app start**, reject external network access and verify HTTP response bodies. Check native select/keyboard access while a real construction slice is held; switch to the restricted fixture before publishing stale work. Separately hold real artwork-decode completions and inject a rejected old completion. Sample both the UI and exposed identities during release. Compare the Node and browser plan/descriptor hashes, read geometry from the door meshes and the SVG, test reload and WebGL-disabled directory use. No arbitrary sleep in place of a publication barrier. The suite keeps a portable failing record and exits nonzero on a failed gate.
4. **Survey** (`test:p03:survey`): verify clean, passing matched receipts and asset SHA-256 before exporting five photos and seven paired/whole maps with a local HTML notebook. Check the built notebook's controls, all images, no WebGL dependency and no page overflow at 390 and 1440 CSS px. `npm run export:p03` runs only the evidence export. It will refuse dirty source **measurements**. Run on a clean commit for a publishable result.
5. **Non-live regressions** (`test:p03:regressions`): repeat the full P02 Node/Workshop/SwiftShader suite, compare its descriptor inventory and actual image/sheet bytes to the accepted originals, compare both resource-count cycles, and run the ordinary client fixture suite. Rebuild the seven-file P06 output and compare its sorted path/byte receipt with the accepted one. This is not a new P06 install or real-server trial.

Outputs in `dist/` are generated and ignored. Rebuilds can replace them. To keep a baseline, copy the measured output before a new run. The browser report carries prior failure IDs when the previous report is present. A clean replay starts with no previous history; compare plan, descriptor and image hashes, not the wall time or whole browser JSON. The committed [replay receipt](replay.json) records the comparisons at the same source revision.

## Inspect the live synthetic Workshop

Build it with `npm run build:street-workshop`. Serve **only** `dist/street-workshop` with a local static file server (for example `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/street-workshop` if Python is installed). Open `/street.html` on that listener. Change the catalogue or film, inspect the frontage, toggle the full street or signed region grid, then stop the listener. Reload resets the selection; the project does not use storage to remember a plan.

The browser captures use a 1440 x 1000 viewport at DPR 1, a 900 x 640 preserved drawing buffer, sRGB JPEG quality 0.84, reduced motion, fixed lights and a 52-degree perspective. [`street-stations.ts`](../../../apps/workshop/street-stations.ts) defines the station rules. The exact eye and target are in [browser.json](browser.json). Only up to 12 nearby detailed entries are submitted; the independent descriptor census does not mount them all. Camera frames and two return cycles are smoke evidence on this pinned software stack, not an FPS, physical-GPU or cross-platform pixel gate.
