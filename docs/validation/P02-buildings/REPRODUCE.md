# Reproduce the P02 building lab

This experiment uses **only local synthetic inputs**. Do not configure an account, start Jellyfin, or run any `:real` or upgrade command. The checked-in [gallery](gallery/index.html) opens offline; it does not need npm, WebGL or a listening process. The live Workshop below is a different application: it composes and renders the descriptors.

## Provenance and environment

- Protocol commit `b3ec4003ff81e8e68c5050cbcd630636a01ea499`; measured composer/renderer commit `b82a14eca0f785d684eabfe14abb85c14b57e8c6`; final capture and independent Node run **`93c7cd15e9824a2032bb5a9366ed2f906c75a04f`**. The later report adds presentation and an evidence exporter, not different buildings. See [HISTORY](HISTORY.md) for the earlier failed attempts.
- Debian 12 amd64; Node 24.22.3, npm 11.19.1, TypeScript 7.0.2, Vite 8.4.0, Vitest 5.1.2, Playwright 1.65.1, Three.js and its types 0.187.0. Lockfile SHA-256 `4cba57464c7ddc02140896a91781c01a939abf91d63e1a13265a305068fd7e29`. Tested Chromium `156.0.8078.108`, ANGLE Vulkan SwiftShader (Subzero), WebGL 2.0. Fontconfig `system-ui` resolved to DejaVu Sans, `fonts-dejavu-core` 2.37-6. No external fonts. Do not infer identical glyph pixels on another OS.
- Descriptor `cinema-cm-1`, rule `picture-houses-1`, palette `print-ink-2`. `[serverId,itemId]` is the identity, not the 32-bit variation hash. X/Z positions are local horizontal centres; Y is bottom elevation in cm. The front of each plot faces +Z with the pavement at 0. Rendering converts cm to m once.
- `apps/workshop/fixtures/cases.ts` fixes all 100 synthetic IDs. `tools/p02/posters.mjs` draws the 20 original PNGs and calculates their 1 x 1 BlurHash DC and content tags. The first phase of the suite regenerates and compares **in memory** without overwriting source. These illustrations are project-authored fixtures under the repository licence, not Jellyfin media or third-party poster licences. The capture suite does not download anything.

## Run from the repository root

Use a clean checkout, the pinned Node major (native TypeScript stripping), the lockfile, and system Chromium. Dependency installation is a build step; it may need the npm registry. `P02_CHROMIUM` can select a different installed Chromium executable, but a different version is a different capture environment.

```sh
npm ci
ulimit -c 0
npm run typecheck
npm test
npm run test:p02
```

The last command runs the following, in order:

1. `npm run test:p02:node`: verify original PNG/hash bytes; generate all descriptors and their SHA-256 in Node; independently check support chains, volume/plot and entrance constraints, fallbacks and order/status/movie-projection equality. A temporary-copy family edit verifies isolation. See `dist/p02-run/node.json` and `isolation.json`.
2. `npm run build:workshop`: build `apps/workshop/` to `dist/workshop/` only. The separate graph is recorded in `dist/p02-build.json`. There is no shared static public directory with the installed client.
3. `npm run test:p02:browser`: start one temporary loopback static listener and a clean private Chromium home. Before app initialisation, instrument contexts and storage and deny non-Workshop network access. Open the **built** entry; wait for fixture readiness and actual image decode. Cycle all fixtures and the five-primary lineup twice, clear between cycles, switch to a non-default case, reload and compare again. Verify response bodies against built file bytes. Close listener and browser and remove the temporary home. No open-ended retry. The runner exits nonzero on any failed gate and keeps diagnostics in `dist/p02-run/browser.json`.
4. On the report revision, `node tools/p02/export-atlas.ts` verifies all images against the capture record, writes the exact measured synthetic descriptors (one per ID) and builds `dist/p02-run/index.html` with an in-memory review form. Open it directly. At the original measured commit the first three steps are the complete capture suite; there was no atlas exporter yet.

The suite replaces ignored measurement files in `dist/p02-run/`. It does **not** promote them into the reviewed gallery. Save runs of interest separately before running again. The [measured Node](node.json) and [browser](browser.json) records are included beside the report. On another report commit the `revision` and hence `nodeEvidenceSha256` will change even if the descriptor bytes do not. Compare the per-ID digests, not whole-file equality across commits. The ordered descriptor-map SHA-256 for the measured cases is `28fc69c35326dd8b45cd45c3d0b0bd98b779a2ad002f36834f4b370e90f89033`.

**Clean replay: PASS.** At `cf637446e97cbe2ae4ab5211a87759efa2091d3a`, a fresh checkout and `npm ci` reproduced all 100 descriptor digests, all 201 JPEGs, the 10 sheets and both complete resource-count cycles exactly on the same software renderer. Typecheck, 129 unit tests and 24 browser fixture tests passed; the P06 payload digest matched. An initial offline-only dependency install could not run because an npm tarball was not cached; the regular locked install fetched it. The capture itself required only the local static listener.

## Capture settings and interpretation

- 1440 x 1000 browser viewport, DPR 1, 900 x 640 preserved sRGB drawing buffer, JPEG quality 0.84, `en-US`, UTC, reduced motion, software rendering. No animation loop, clock input or navigation simulation. The silhouette is mass/roof geometry only, neutral lighting, no posters, material colours, sign text or facade ornament.
- Fixed street camera: 48° perspective, `(-8, 1.65, 18)` m looking at `(0, 5.1, -3.35)`. Silhouette: orthographic `(-19.5, 17.6, 31.6)` looking at `(0, 7.7, -7)`, half-height 11.2 m. Lineup: orthographic `(-14, 38, 71)` looking at `(0, 6.8, -6.5)`, half-height 34.5 m; plot centres 18.2 m apart. The browser runner uses plate 01 from each family for the lineup. See `src/rendering/building-preview/index.ts` for fixed lighting, fog, shadows and stage geometry. No camera is tuned per fixture.
- Compare per-ID Node vs browser descriptor SHA-256 exactly. Pixel/JPEG signatures apply only to this pinned stack. A downsampled quantised pixel signature screens for blank, duplicate or mismatched captures; exact JPEG and mass/roof geometry hashes disambiguate duplicates. There is **no** claim of pixel identity across GPU drivers or of 100 perceptually distinct designs. [Review instructions](REVIEW.md).
- For the live controls, serve **only** `dist/workshop` using a local static file server, for example `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist/workshop`. Open `http://127.0.0.1:4173/`, use the family/study selectors and the three camera buttons, then stop the server. `Inspect descriptor` shows the family rule, contacts, mounts and fallbacks. A fresh load resets the selection.

## Media client separation

```sh
npm run build:client
npm run test:browser
npm run build:p06
```

These use local fixtures only. Check the build-time module guards, `dist/p01-build.json`, and the actual P06 payload tree against [the accepted inventory](../P06-deployment/run.json). The tree digest hashes sorted JSON lines `[relativePath, fileSha256OrD]`, with `"d"` for a directory; filenames are ordered bytewise. The measured P06 candidate still has seven files and its previous digest. No real-server regression or installation is part of P02.
