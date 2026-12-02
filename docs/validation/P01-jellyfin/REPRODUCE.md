# Reproduce the P01 experiment

This is a development lab recipe, not an installation procedure for Jelly Town. It must not be pointed at an existing Jellyfin installation. There is no proxy and no application runtime on the server.

## Built-entry regression checks (no Jellyfin needed)

From the repository root, use the Node version in `.node-version`, npm, and desktop Chromium. Set `P01_CHROMIUM` to the executable if it is not `/usr/bin/chromium`. Without a system binary or override, install the matching Playwright Chromium first. The fixture runner uses a fresh temporary browser home and a loopback Vite preview on port 18797. It does not certify real authentication, permissions, decode or server writes.

```sh
ulimit -c 0
npm ci
npm run typecheck
npm test
npm run build:client
npm run test:browser
```

Inspect `dist/p01-build.json`, `dist/client/.vite/manifest.json` and `dist/client/p01-assets/notices.md`. The inventory and development manifest are not part of the diagnostic entry installation.

## Real-server run

Use a disposable unprivileged Debian 12 amd64 environment with the [package verification tools](../../../tools/p01/lab/README.md), `/proc`, DejaVu Sans Mono, the above client build and a free TCP port 18796. Only package provisioning needs upstream downloads. Use a private directory outside the repository. The FFmpeg wrapper uses the pinned libraries and a software encoder. See the [package identities and hashes](../../../tools/p01/lab/manifest.txt).

```sh
umask 077
ulimit -c 0
export P01_LAB="$(mktemp -d /tmp/jt-p01.XXXXXX)"
lab=tools/p01/lab
"$lab/provision.sh"
"$lab/start.sh" &   # waits for the owned server; keep this shell running
```

After the new server is listening:

```sh
"$lab/check.sh"     # stop if the listener/isolation checks fail
node tools/p01/fixtures.mjs "$lab/ffmpeg.sh" "$lab/ffprobe.sh"
node tools/p01/provision.mjs
node tools/p01/install-test-entry.mjs
npm run test:p01:real
```

Fixture generation and initial account/library setup are **one-shot** on a fresh lab. Do not repeat them on an initialized installation. The test adds only `web/p01.html` and `web/p01-assets/` to the extracted copy; `/web/index.html` remains the matching official client. The runner verifies process/listener ownership, server/version identity and the installed entry hash. It refuses a missing lab rather than substituting mocks. Use a clean checkout/build of the stated revision.

The measurement is repeatable on the same disposable lab: rebuild, install the diagnostic entry, preserve earlier `measurement.json` privately, then rerun `npm run test:p01:real`. It resets **only** the synthetic B's standard played state, revokes a temporary test device, and temporarily disables B's playback in the denial case. The harness restores B's policy in `finally`. Never use these tools on personal media. The setup account is not used in the application.

## Interpret and close

- `tools/p01/stock.mjs` logs each reader into the actual stock UI in separate contexts. It reads visible library cards, reopens details and clicks through to played video. It is independent of the adapter. `switch.mjs` intentionally uses one diagnostic context across the two accounts. Synthetic IDs are compared in RAM; no login state is exported.
- `measure.mjs` records HTTP outcomes, method, item/source/session correlations, elapsed times, decoded frame counters, stock positions and storage **categories**, not raw requests. Timers in Playwright coordinate observations; `currentTime`, frame callbacks and decoded PCM come from the real media element. Compare the burned-in media time and timed cue in the private video-only crops. A tuneable test timeout is not a substitute for 30 s of uninterrupted advancement.
- Exit code 1, an interrupted run, a missing case or diagnostic is not a pass. Check every case, including `privacy-audit`, external attempt count and `interruptedAt`. Compare against the [original gates](EXPERIMENT.md). Review the summary before publishing; never attach raw browser/server logs, full URLs, environment or server data.
- When finished, run `"$lab/stop.sh"` and check that port 18796 is no longer listening. The lab directory is private and contains credentials; it is not a build or evidence artifact.
