# Reproduce P05

Use the commit IDs and commands in [run.json](run.json), the checked lockfile, unprivileged Debian 12 amd64, Node from `.node-version`, and system Chromium. The final real observer adds a post-Stop UI check to the same measured application bytes. Its source is `d4e900cb420c3e62730ac6a514ba5b2fe1c4915d`; the locked six captures and prior-experiment regressions used `f8b7265b0cce3ea0452bd64aedcfff4ca9de781e`. Run suites sequentially; several of them load SwiftShader. This is a development experiment, **not** an install recipe for a running Jellyfin system.

## Without any server or account

```sh
umask 077
ulimit -c 0
npm ci
npm run typecheck
npm test
npm run test:p05
npm run test:p05:review
```

`test:p05` runs the deterministic walk replay, builds only the P05 entry and exercises its built UI on an ephemeral loopback fixture. The HTTP fixture is deliberately not a Jellyfin server. The six 1280 x 800 JPEGs and JSON go to `dist/p05-fixture/`. Camera timing and capture pixels can vary along a route; compare identities, viewpoints, transitions and gate results, not an exact dynamic-frame hash across machines. The hashes in the published receipt identify the actual captures. `dist/p05-build.json` is the independent JS chunk inventory. `dist/p05-source.json` fingerprints application build inputs; neither is installed.

The review command needs the six captures first. It builds `dist/p05-review/`, a static contact sheet with a separate, optional local rehearsal, and runs its own browser check. Serve a copy of that directory from a local static origin to try the rehearsal; no server credentials, service worker or external resources. Its only film is a ten-second original picture leader, not a library or server fallback. To reproduce the leader on a machine with FFmpeg, libx264, AAC and DejaVu Sans Mono: `sh tools/p05/make-leader.sh NEW-FILE.mp4`. It will not overwrite a file.

For older experiment regressions run `npm run test:p03`, `npm run test:p03:survey` and `npm run test:p03:regressions` sequentially. This includes P02, the non-live P01/P06 browser fixtures, and the byte check of the historic P06 release candidate. No previously provisioned lab is needed for those commands.

## Restricted, real playback

**Never reuse P06, an existing household media tree, real credentials, or someone else's server.** This protocol has no configurable remote target. Use the [P01 signed-package prerequisites, manifest and ownership requirements](../../../tools/p01/lab/README.md); the same synthetic four-film generator and matching stock UI are required. Port 18796 must be free. Use a private, durable directory outside the checkout, with enough disk space for the extracted packages, media and temporary software transcodes. A new lab is one-shot. Keep the path and its private account record out of logs and commits.

```sh
umask 077
ulimit -c 0
export P01_LAB="$(mktemp -d "${TMPDIR:-/tmp}/jt-p01.XXXXXXXX")"
lab=tools/p01/lab
"$lab/provision.sh"
node tools/p01/fixtures.mjs "$lab/ffmpeg.sh" "$lab/ffprobe.sh" --stage
DOTNET_PROCESSOR_COUNT=2 "$lab/start.sh" &
```

Wait for the stock server to finish startup. Run the isolation check; do not continue unless it passes. The following operations **add new restricted lab accounts and synthetic libraries**. The marker is created exclusively from the actual new server's incomplete-wizard response **before** setup. Do not recreate or backdate it. Media stay outside scanned folders until account restrictions are in place. This severs the earlier overlap of account provisioning and scanning without changing package pins, fixture content or permission policy.

```sh
"$lab/check.sh"
node tools/p05/lab.mjs attest
node tools/p01/provision.mjs --publish-staged
npm run build:p05
node tools/p05/lab.mjs install
npm run test:p05:live
```

Setup may fail on this pairing. See [lab bring-up and failed runs](HISTORY.md). Stop on a guard or setup failure. Do not replay the wizard, add more folders, assume an interrupted account is restricted, or edit a database. A stopped owned server can be restarted under the **same** lab path; repeat isolation, identity and membership qualification. A complete original fixture record, corroborated server state, an actually restricted Reader B, exact signed payloads, a pristine stock index and matching installed/served app bytes are necessary. If not established, the real gates are BLOCKED, not mock passes.

The diagnostic copy adds only its own guarded `p05.html` and `p05-assets/` to the extracted web root. There is no runtime proxy. Earlier hash-named P05 assets can coexist on repeated installs but must never be requested as current build chunks. To repeat a run, preserve the earlier **redacted** `dist/p05-live/run.json`, rebuild/install, then rerun. Where needed, the harness resets only Reader B's standard played state for Direct and Encode after verifying their identity in the stock UI, and verifies the reset with stock. It performs ordinary playback writes. Other users, the stock files, and the old deployment trials are not reset. Synthetic 403 and delayed poster cases are labelled injections. No review or real-server test should use saved storage state from another context.

An optional encoder cross-check can be made without exposing any raw log. On the verified lab, take a private inventory of its `FFmpeg.Transcode-*.log` names before the real replay. Compare only new records after it. Count the ones naming the original Encode fixture, `mpeg2video` input, native MPEG-2 to `h264 (libx264)` mapping, H.264 output and HLS container. Report just the counts and codecs, never those names or contents. This is supplemental to actual advancing video and authenticated session correlation; it does not substitute for either.

On completion run `"$lab/stop.sh"`, verify that the loopback listener is gone, and close the private browser profiles. Keep package files, raw logs, account records, core dumps and device/session URLs out of the evidence. Inspect every case status, exit code, interruption and privacy audit before drawing a conclusion. A generated report by itself is not a pass.
