# Reproduce Checkpoint B

## Static client and local checks

Use the repository's `.node-version`, npm lockfile and Chromium (set `P01_CHROMIUM` if the browser is not on the default path). Use a clean checkout. The builds replace only their own generated output directories. No Jellyfin, lab variables, personal account or media are required here.

```sh
set -e
umask 077
ulimit -c 0
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run test:browser
```

`test:browser` builds both the production entry (`dist/client/index.html`) and P01 (`build:p01`, now `dist/p01/p01.html`). It uses a loopback preview on port 18797; do not run two copies at once. The production specs serve the emitted files, mock Jellyfin HTTP, and use a short, tracked synthetic reel for native frame and presentation checks. Two explicit P06 build modes still exercise the independent stock-link variants. These tests do not install a client or qualify a real backend.

`dist/client-build.json` lists script hashes, sorted module IDs, synchronous imports and lazy imports. It is outside the client. Only the index and `client-assets/` belong to the media build. No demo account, fixture, reel, Three.js or official client ships inside it. The admin link assumes the **matching, independently authenticated** official client has been retained separately. B is not an installer and does not recommend replacing a working web directory.

Additional controls on the named Linux/Chromium toolchain:

```sh
npm run test:p05 && npm run test:p05:review
npm run test:p03:regressions
```

The latter reruns P02 geometry/gallery checks, the street build and the browser suite, then [compares actual bytes](../../../tools/p03/check-regressions.mjs). It rebuilds **immutable historical P06 source** with its lockfile in a fresh temporary tree and checks the original accepted digest. It checks the current media payload separately. This needs Git history containing both historical objects, not a shallow source export. No original receipt is updated. `build:p06:fallback` and `build:p06` in the current checkout both target `dist/p06/`; run the regular mode last when using the diagnostic. Use each Phase 3 recipe at its recorded revision to replay its original bytes and commands.

### Synthetic review capture (not another test suite)

The [three review images](capture.json) use the [P05 HTTP fixture](../../../tools/p05/fixture-server.mjs) and its [browser helpers](../../../tools/p05/fixture-browser.mjs), not private media. Build the client and P05. Start the loopback fixture with its original raster posters. In a fresh reduced-motion, no-graphics context at 1280 x 800, route only `/web/index.html` and `/web/client-assets/*` to `dist/client/`; let the fixture handle API and artwork. Sign in as synthetic Reader A without Remember. Wait for the three rows, two decoded posters and one placeholder; capture the directory, then open the third row, Paper Moon Parade, and capture its details. Go Back and capture the directory at 390 x 844. The recorded run had no horizontal overflow at that width. These screenshots are not pixel goldens, evidence of live playback, or a human accessibility review.

## Private real-media check (optional; no mock fallback)

Only use the [P05 disposable synthetic lab protocol](../../validation/P05-interaction/REPRODUCE.md) on a compatible unprivileged Linux host. The lab must already have the original private fresh-wizard attestation, synthetic accounts and media at their **original path**, pinned packages, a pristine stock entry, and an owned, loopback-only Jellyfin 12.4.0 listener on port 18796. Do not set up household media, point the observer at another server, move a library, recreate an attestation or relax a failed qualification. The command accepts no server URL.

Use the built production client and a fresh browser profile. On the recorded pairing, the application uses the system Chromium and the independent stock client uses Playwright Firefox with the qualified lab's FFmpeg libraries. Installing that **test browser** may need a download; it is not a client or server dependency. In a browser profile where stock attempts a foreign request, the observer blocks it and refuses that stock comparison. It does not automatically retry with a different browser or allow foreign assets.

```sh
# With the existing, qualified P01_LAB set privately, at its original path:
set -e
umask 077
ulimit -c 0
npm run build:client
npm exec -- playwright install firefox
tools/p01/lab/check.sh
B_STOCK_BROWSER=firefox npm run test:foundation:real
```

The observer rechecks the owner, listener, public identity, stock index, package and media hashes **before authentication**. Stock and application contexts use the actual restricted test reader. Only the app context substitutes local static bytes at `/web/index.html` and `/web/client-assets/*`; its API, artwork, media, reporting and logout go to real Jellyfin. Stock uses the actual stock files in an independent context. A private replay can change normal synthetic playback positions; it never provisions, resets watched history, edits policy, installs files in the webroot or modifies a database directly.

Each invocation writes a separate redacted receipt under `dist/foundation-live/`. Inspect qualification, stock membership, Direct, HLS and track-choice outcomes separately. The last case requires a new restricted context, decoded audio frequencies, a timed selected subtitle, Off, continuous absolute positions and matching encoder releases before logout. Check decoded frames, encoder corroboration, matched reports, media positions, request/renderer counts and storage call **and** residue checks. A failed or blocked case is not a pass. On completion, stop the test listener with the [guarded stop procedure](../../../tools/p01/lab/README.md). Never export the lab directory, profiles, credentials, unredacted requests or server logs.

See the [gate definitions](CHECKS.md) and [foundation report](../../FOUNDATION_REPORT.md) for results and outstanding qualification.
