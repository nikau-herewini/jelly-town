# P01 results: Jellyfin connectivity

**Verdict: the tested round trip works.** A restricted reader went from login to a decoded movie in the diagnostic client, stopped after a seek, then resumed at the reported position in the unmodified stock client. Both direct MP4 and HLS video encoding passed. This is a Phase 3 experiment on one pairing, not a release or a cross-browser support statement. Human review accepted the bounded result (PR #2).

[Predeclared gates](EXPERIMENT.md) · [run measurements and report timelines](run.json) · [reproduce](REPRODUCE.md)

## What ran

- Code and runner: `a49ef6a1f730211a54a11acdcba626b192d09c15`. Debian 12 amd64, Node `24.22.3`, npm `11.19.1`. `npm ci` in a fresh checkout from a populated offline cache reproduced every emitted client file. Strict typecheck, 99 Vitest tests, built client and 22 built-entry Playwright fixture tests passed. Fixtures do **not** establish real-server or decoding results.
- Signed upstream server/web `12.4+deb12`, FFmpeg `8.1.3-2-bookworm`, software `libx264`. The lab extraction used [17 pinned payloads](../../../tools/p01/lab/manifest.txt), no root or global package installation. API `12.4.0`; [versioned schema](https://api.jellyfin.org/openapi/stable/jellyfin-openapi-12.4.json) SHA-256 `02a6064916b7e08f1f1d8d7ffc1fb1c7623df0e378729fcd7fd353766868036e`.
- SDK `1.0.2`, Axios `1.21.1`, hls.js `1.7.4` locally bundled; React/React DOM `19.3.1`, TypeScript `7.0.2`, Vite `8.4.0`, Vitest `5.1.2`, Playwright `1.65.1`. Headless system Chromium `156.0.8078.108`, 1280 x 800 CSS px, DPR 1, on a shared Ryzen 7 5700U host with no physical GPU exposed. Browser capability hints were **not** counted as playback.
- A single loopback-only HTTP server at its root prefix served the stock entry and a separate `p01.html`. No API proxy, replacement webroot, runtime CDN or new production service. Fresh stock and diagnostic contexts; server and filesystem already warm from qualification and prior runs. Playwright routing disables browser HTTP caching. Startup starts at the explicit Play click, not server boot or page navigation.
- Four original synthetic movies, local NFO metadata (2026, `Experiment`), moving 320 x 180 frames at 24 fps with burned-in time, about 360 s long. `P01 Direct`: H.264 baseline/AAC MP4; `P01 Encode`: MPEG-2/MKV + English 440 Hz and French 880 Hz AAC + timed external English SRT. `P01 Restricted` and `P01 No Poster` reuse the MP4 bytes but are distinct library items. Three 120 x 180 original posters. Actual movie digests, stream types and lengths are in `run.json`; independently generated containers need not be byte-identical. Fixture generation is in `tools/p01/fixtures.mjs`.
- Non-admin A: shared + restricted libraries; B: shared only; empty reader: empty library only. B normally permits software transcode; client requests at most 20 Mb/s, disables direct stream and video copy. Resume policy: minimum 300 s movie length, 5-90% window. Stop near 87/360 s tests **resume**, not completion. No setup credentials or administrator key in the client.

## Gate results

| Predeclared gate | Status and evidence |
|---|---|
| 1. Authorised catalogue/art | **PASS.** Complete ID sets from actual stock library cards matched page-size-one adapter rows: A 4/4 across 4 pages, B 3/3 across 3. Zero forbidden returned/displayed rows or art requests; the restricted title was not in B's local search. Stable IDs and fixture year/genre checked. A decoded 3 posters, B 2, each had 1 labelled fallback. Tag-matched, structurally valid BlurHashes: 3/3 and 2/2 **of tagged images**, respectively. There was no world descriptor generator to test. |
| 2. Auth lifecycle | **PASS.** Public probe and `Users/Me` before restore. Default reload returned to login; opt-in reload restored only the verified identity, not the search or selected movie. Real test-device revocation invalidated the remembered login. Normal sign-out: HTTP 204 then HTTP 401 for the old binding. With simulated network loss, local sign-out cleared the record and explicitly did not confirm remote revocation. Restore network-failure/retry UI was a **fixture** check. |
| 3. Isolation and failure | **PASS in the named lab plus controlled failures.** Held an actual HTTP 200 page containing A's exclusive ID and that item's HTTP 200 poster. Signed A out and B in on the same page before releasing either. Neither response published an A row, poster, selection or player intent into B. Successful route fulfillment means a response was released, not proof that an already cancelled fetch consumed its body. Unit/fixture tests also cover deliberately late negotiation and callbacks. Actual empty library and disabled playback were exercised; HTTP 401/403, slow page/poster, library and item denial, network failure and retry were also exercised with controlled responses. |
| 4. Playback/reporting | **PASS for these two sources.** See timings below. Required 30 s and frame advance at rate 1 on each path **before** the seek. Server session method, source, item, play session and accepted start/progress/stop agreed. Pause, seek to 85 s, continue and stop near 87 s. Nonzero resume used the full movie timeline, including on HLS; a paused progress report matched the actual resumed element time. Server no longer listed the diagnostic movie as playing after stop. Encoder release returned 204; that is not a promise of immediate transcode-cache eviction. |
| 5. Decision 00 | **PASS for the exercised media path.** Persistent-API instrumentation ran before startup across account changes, media actions and reloads. All measured app storage calls were get/set/remove on the auth key. No other local/session storage residue, cookies, IndexedDB databases, Cache Storage, service-worker registrations or OPFS entries. Only explicit opt-in set a record, with exactly `token`, `serverId`, `deviceId`; key binds version/origin/prefix. No observed third-party destination, credential-bearing diagnostic or unexpected client write. Normal stock-client state was isolated in other contexts. This is a browser/API/build audit, not forensic proof about the browser's or server's internal caches. |

These gate passes are **not** passes for an entire release. M01 passed on this pairing. M07 is **PARTIAL** (real consumption passed; fullscreen/return did not run). A02-A04 and A07 have media-path evidence only; M04 and M10 have partial art/failure evidence. A01 and all installed-release claims are **NOT TESTED**. A physical integrated-GPU benchmark is **BLOCKED on this host**, not a failed P01 media test.

## Actual transport, tracks and server effects

Final run: **2026-12-02 02:37 UTC**, 21/21 real-lab cases passed.

| Measured value | DirectPlay | Video transcode |
|---|---:|---:|
| Explicit Play to first frame | 111 ms | 261 ms |
| Uninterrupted advance / frame-count increase | 30.014 s / 714 | 30.010 s / 715 |
| Distinct authorised HLS segment paths, including buffered and sought ranges | n/a | 78 |
| Runner action to PlaybackInfo response | 67 ms | 54 ms |
| Runner action to first segment response | n/a | 264 ms |
| First new FFmpeg log event to first `.ts` file event in the lab's transcode directory | n/a | 41 ms |
| Accepted stop at (seconds) | 87.049006 | 87.043516 |
| Stock saved / observed playing (seconds) | 87.049006 / 87.049006 | 87.043516 / 87.064375 |
| Absolute delta from stop (5 s gate) | 0.000 s | 0.021 s |
| Diagnostic app resumed at (seconds) | 87.049006 | 87.066573 |

The browser first-frame timer starts at the DOM click; the runner network timer starts before the Playwright click action. The 41 ms filesystem interval is a server-side startup observation, not the entire pipeline or proof of a cold encode.

The server independently reported `DirectPlay` with no encoder for MP4; for HLS it reported `Transcode`, H.264/AAC and `IsVideoDirect=false` on MPEG-2 input. Startup is below the favourable-condition ~3 s target on both individual samples. `run.json` includes report kind, paused flag, absolute seconds (10,000,000 ticks/s) and HTTP status for every report in these sequences. Stock positions came from a fresh detail read **and** the stock video actually resuming, not an SDK echo. Segment timings include local I/O and delivery; they are not pure codec CPU times or a percentile benchmark.

**Tracks: PASS for the synthetic pair.** Decoded PCM from the playing element measured 439 Hz before and 879 Hz after selecting the second track (fixtures: 440/880 Hz). The absolute position moved from 87.360 to 87.705 s, not back to the start. At 87.726 s the showing subtitle matched `P01 cue 17` (85.0-89.9 s); selecting Off removed it and playback resumed. The reviewed video-only crop showed the subtitle over the moving test signal with burned-in time `00:01:27.667`; both resume crops showed `00:01:27.042`. No audio-device or listener assessment was made.

B's stock details changed from unwatched to watched and back after the two deliberate standard user operations. For denial the setup harness temporarily disabled B's playback, encode and remux, checked the policy, then restored it. PlaybackInfo returned HTTP 200 with all three source delivery flags false and no transcode URL. Zero media delivery, playing starts or decoded frames; a visible error was shown. The UI did not fall back to a different account, stream or URL. An HTTP success for `PlaybackInfo` alone does not grant playable media.

The diagnostic client's only non-read routes were standard authenticate/logout, PlaybackInfo, Playing/Progress/Stopped, user played/unplayed and active encoder cleanup. No custom metadata, preferences, world state, replacement history or offline queue. Setup/revocation/policy changes by the **lab control** are separate from this inventory. The audit does not claim that every internal Jellyfin database row is unchanged.

## Failures and retries

| Observation retained | Correction or disposition |
|---|---|
| First full run: direct first frame 244 ms, 719 frames over 30.013 s, stock delta 0.001 s; HLS timed out with zero advancing frames even though the server encoded H.264. The loader repeatedly requested `bytes=0-0` of a segment. | hls.js uses `rangeEnd=0` for a whole segment and positive ends are exclusive. Fixed the guarded loader, added range regressions, then reran actual 30 s playback. A manifest or short smoke run alone was not accepted. |
| Earlier storage snapshots were empty but a storage availability probe wrote and removed a non-auth key. Axios also read a cookie unnecessarily. | Eliminated the write probe, disabled Axios XSRF probing and verified access attempts **as well as** end-state residues on the final build. No privacy pass was inferred from an empty store alone. |
| Intermediate real run failed remembered restore, direct application resume, audio selection and online-logout verification. | Tightened the auth binding/record and wait for actual row replacement when paging. Corrected the harness's Fetch `status` property check. Reran reload, nonzero resume and real remote token invalidation. |
| A selected second audio track still decoded at 439 Hz (default then measured at 442 Hz). A track list and an accepted request were misleading. | On 12.4, the requested stream index alone selected the default; supplying the negotiated media source **and** index selected the intended track. Used guarded external subtitles with an explicit Off choice. Verified with decoded PCM, timed rendered cues and a position-preserving renegotiation. |
| The real policy denial was not necessarily HTTP 403 or a named API error. An assertion requiring one of those failed. | Retained the failure. Compared actual policy and server source flags with the working case; require concrete refusal **and** zero delivery/starts/frames, not just a UI error. Injected HTTP 403 remains a separate test. |

## Reuse and debt

- **Retain for evaluation:** plain media types, installation checks, user-scoped SDK mapping, epoch/cancellation tests, standard report and release sequence, guarded loader and the tested full-VOD timebase. They do not depend on a renderer. Runtime build checks reject test, Workshop and Three.js modules. The only persistent writer is `src/jellyfin/storage.ts`.
- **Prototype only:** one-row diagnostic browser/composition and in-RAM visited-page search; lab setup, original media generation, instrumentation, PCM probe and stock automation. Keep those tools out of client builds. No production index, JellyPad, shared session service or world subsystem was added.
- **Refactor before reuse:** separate projection/search ownership from React, bound the full-session index for larger libraries, and harden turnover and error reporting for inaccessible or changing sources. Subtitle/track support is deliberately narrow. Native file delivery needs a scoped query credential because the element cannot set headers. At the tested root, CSP confines media to the origin, referrers are suppressed, and foreign media redirects were blocked in the built fixture. Fetch/HLS/subtitles use guarded header requests and reject redirects. Proxies/server logs can still see the native query; require trusted HTTPS and redaction outside this loopback lab. Native prefix delivery is disabled until safe routing is validated.
- **Cost/licences:** separate SDK/Axios chunk 208,719 bytes (39,050 gzip); lazy hls.js 579,037 bytes (178,921 gzip), above Vite's 500 kB warning. These are emitted bundle sizes, not wire-time measurements. No worker or GPU benchmark. The local notices include SDK MPL-2.0, Axios/React/scheduler MIT and hls.js Apache-2.0; a release/source and official-client packaging audit is still required.
- **NOT TESTED:** second engine, untested containers/codecs, remux-only sources, live media, encrypted streams, physical sound output, hardware transcode, production TLS/proxy/prefix, drop-in deployment/admin, abrupt tab loss, fullscreen/world transitions, accessibility review or ordinary-GPU performance. No claim of deterministic world reconstruction from this movie-only experiment.

After the run, B's restricted policy was verified restored; the qualified lab server was stopped and the TCP listener verified closed. Private credentials, server state, logs and original screenshots are not evidence in the repository.

**Checkpoint:** P01 review completed before P06 work began. No Decision 00 exception, compatibility expansion or Phase 4 work is proposed.
