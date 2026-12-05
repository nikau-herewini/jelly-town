# P05: the street can go away; the movie stays

**On the tested pairing, a restricted reader reached a movie through either a real cinema door or a keyboard-only directory.** Direct MP4 and server-transcoded HLS kept the original video and playback session through fullscreen and a genuine WebGL context loss. Neither route needed a second production service or a saved town. Human usability, assistive-technology and visual verdicts are separate from these measurements.

[Protocol](EXPERIMENT.md) · [Review the six views](REVIEW.md) · [Run receipt](run.json) · [Real restricted playback](live.json) · [Synthetic built browser](fixture.json) · [Failure history](HISTORY.md) · [Reproduce](REPRODUCE.md)

## Pairing and boundary

Protocol committed at `9719f1e` before implementation. Locked application, walk, captures and regressions: `f8b7265b0cce3ea0452bd64aedcfff4ca9de781e`. Final real observer: `d4e900cb420c3e62730ac6a514ba5b2fe1c4915d`, with the same nine application files. Both observer revisions and the reason for the extra post-Stop check are in the [history](HISTORY.md). One static diagnostic entry beside the matching stock UI, not a release or a P06 replacement. A session owns its single native video and verified SDK client. The optional view receives authorised movie rows, decoded art and a deliberate open-details callback, **not** the session or player. Sign-out revokes its lifetime. The one-block booth refuses oversized/incomplete projections instead of silently omitting permitted films.

Debian 12 amd64, shared Ryzen 7 5700U host, 16 logical CPUs and 61,187 MiB visible memory; system Chromium 156.0.8078.108, 1280 x 800 CSS px, DPR 1, ANGLE/SwiftShader. Node 24.22.3, npm 11.19.1, SDK 1.0.2, Three 0.187.0, Playwright 1.65.1. Private cold browser contexts; returns and presentation changes within a context are warm. No physical display, power, integrated-GPU, frame-rate or audible loudness measurement. P04 has not been run.

The real pairing used an attested fresh, loopback-only Jellyfin 12.4.0 and matching web client, verified FFmpeg 8.1.3-Jellyfin, synthetic 360 s, 320 x 180, 24 fps signals with AAC, and the existing 20 Mbit/s negotiation ceiling. Real Reader B was not an administrator and had only the Shared library. Stock B and the new directory independently returned the same three permitted IDs: Direct, Encode and No Poster. Restricted was absent. The P01/P06 historical installations were not measured again.

## I1: intention, not proximity — PASS on the fixed route

The independent CPU walk replay traversed both neighbouring doors 20 times at **each** of 16.67 and 100 ms per active frame. In the built browser the driver also walked past both real rendered doors 20 times, alternating direction, without activation. The locked run recorded 4,535 pose samples; a separate full repeat recorded 4,567. It observed the camera through actual GL view matrices, DOM view transitions, native play events and network negotiations. **Zero unwanted details, watch views, negotiations or play starts.** A passive camera sample is not a click.

The algorithm needs 450 ms of continuous eligible **active simulation time**, within 550 cm and a 12 degree half-cone. Dropped or suspended time does not buy a preview. The exact threshold, reset, front face and an otherwise in-range ray blocked by the real portal were tested independently of pixels. The built UI showed the two correct neighbours when intentionally sighted, kept focus on the street, and cleared on turning away or retreat. A stale preview did not open details. `E` opened the corresponding DOM panel, released movement and capture, and visibly focused the title. Back restored the street without recapturing the mouse.

## I2: contact and input ownership — PASS for measured cases; physical focus change NOT TESTED

The 30 cm radius, 180 cm high body swept real transformed part bounds and slid along contact tangents. An independent part-local distance oracle checked both door approaches, diagonal and straight corner contact, front jamb deflection, wall sliding, and the active-frame cap at both rates. Both target stops were reachable, with no sampled penetration or catch-up leap. The rejected near-wall start and the original redirected corner routes are retained, not quietly replaced with easier geometry.

Input used WASD at 240 cm/s, 90 degrees/s arrow turns, and 0.18 degrees per CSS pixel for drag/captured look. The browser acquired and released **actual** pointer lock. Unlock and a trusted canvas blur with a movement key held did not leave the controller moving. An injected two-second window blur produced no continuing GL draws/uploads or return jump. Refused capture, drag look, keyboard turns and reduced motion all left a way to use the street or directory. No actual OS alt-tab, physical walking comfort or device responsiveness is inferred from headless Chromium. This is not a general collision engine or a P04 speed test.

## I3: real presentation, progress and recovery — PASS for both tested methods

Each main trial started by walking to the actual authorised door, dwelling, pressing `E` and choosing Play. All report/item/source/session comparisons were made in memory. On fullscreen entry/exit the original DOM video, source, position and play session were retained. The harness paused the actual media element and set its position to **90 s** in fullscreen; playback resumed. This checks native playback state, not a human dragging the scrubber. The renderer had actually drawn and uploaded before the observation, so zero settled work is not a measurement of a nonexistent renderer.

| Main trial | Initial advancement / frames | Settled fullscreen interval; callbacks / draws / uploads | Advancement / frames after real context loss | Reported stop = stock saved (s) | Delta on fresh app resume (s) |
|---|---:|---:|---:|---:|---:|
| Native H.264/AAC Direct | 5.025 s / 121 | 1,105 ms; 0 / 0 / 0 | 2.011 s / 48 | 93.746 | 0.009 |
| MPEG-2 to H.264 HLS | 5.015 s / 120 | 1,104 ms; 0 / 0 / 0 | 2.038 s / 49 | 93.476 | 0.013 |

One negotiation, one start, matching progress and one stop per original presentation; accepted reports from the expected authenticated principal. For HLS, two playlists and **80 distinct segment paths** in the initial cycle were successful and header-authenticated; their item, media source and play session matched. No credential-bearing HLS URLs. Five new [private encoder-record checks](encoder-replay.json) in the locked `f8b7265` trial independently identified the original MPEG-2 input, software H.264/libx264 output and HLS container. Only aggregate counts were retained. The direct native media URL used the P01 same-installation transient key, not an administrative API key. Stock details corroborated saved position; reloading and signing back in produced real resumed frames within the predeclared 5 s gate. On both resumed Stops, the watch controls disappeared and the correct details title regained focus. P01, not this short presentation experiment, measured 30 s uninterrupted playback per codec.

A separate **healthy** Direct cycle acquired pointer lock, entered details with a movement key held, played, entered/exited fullscreen, stopped and returned to the original street. The same canvas/context regained focus, no automatic lock and **0 cm displacement**; a new key turn worked. Native keyboard volume changed 1.00 to 0.95 and back. The loss trials instead recovered to the permitted directory. A deliberately injected 403 produced no play or report and a subsequent real Direct retry advanced. Releasing a held real poster after sign-out produced zero stale views/focus updates; the server rejected the old credential with 401. Fixtures additionally held a world import, real image decode, image HTTP completion and an invalid session at controlled points.

## I4: no world required — automated path PASS; human/AT evidence OPEN

Two clean restricted contexts used real keyboard events from sign-in through the **non-first** film, actual HLS playback, Stop/Back and restored source-row focus. No locator-based focus, mouse clicks or synthetic player clock on these paths.

| Real keyboard trial | Trusted keydowns / pointerdowns | Inventoried JS / Three chunks | WebGL attempts / created | Decoded advancement |
|---|---:|---:|---:|---:|
| Default directory, graphics disabled | 60 / 0 | 4 / **0** | **0 / 0**, no canvas | 2.021 s / 48 frames |
| Explicit opt-in, renderer creation refused | 66 / 0 | 6 / **1** | **1 / 0**, alert and search focus | 2.011 s / 47 frames |

Inventory was built from actual module membership, not just filenames. The browser accessibility tree exposed named inputs/buttons/headings, visible focus, populated polite status, and an assertive recovery alert. Back from a destroyed street also targets Search if a last-used filter excludes the former row. Across seven real app contexts: zero unplanned writes, external requests, credential-bearing diagnostics, unknown scripts or retained application stores; see the individual audits. This does not describe the independent official client's storage or every possible server-side background task.

**Human keyboard-only user: NOT TESTED. Named screen reader/browser: NOT TESTED.** A browser AX tree does not speak. The review aid offers an optional rehearsal with the actual DOM/player and a tiny original local film, without credentials or a server. It is not another real-server measurement or a WCAG claim.

## I5: integrated review — PASS for the combined interface

Six full-viewport captures pair the same eye-level route, intentional preview and open details under normal and reduced settings. See the [review sheet, scope and prompts](REVIEW.md). These are built UI + actual street captures, not isolated P02 renders. The reviewer's response was "LGTM" to the combined interface. No per-plate or per-criterion scores were supplied.

## What else was checked

Strict TypeScript and **189/189** unit cases passed, including the 28 walk cases. The two pinned-input built-fixture runs passed all 16 cases. The [clean restricted replay](live-replay.json) passed all ten checks without a cleanup warning. Its Direct and HLS resume deltas were 0.007 s and 0.010 s. Afterward the stock entry still matched the original bytes, the guarded lab was stopped and its loopback port refused connections. The portable review page passed a narrow touch-emulation check and a desktop keyboard rehearsal with actual advancing local media. [Regression comparison](regressions.json): all five P03 plan digests, five street images, ten SVGs, descriptor and anchor inventories, and both per-station resource cycles matched; P02 reproduced 100 descriptors, 201 images, ten sheets and both cycles. All 24 non-live P01/P06 browser fixtures passed. The seven-file P06 payload hash remained `3ccb708d688444059f9be54fa51ff63a89cb99f62668c0ffa133346b9ca2f8ae`. No stock deployment or one-shot upgrade trial was repeated.

## Decision and acceptance impact

- **M06:** supported on the measured neighbours and modes. **M07:** supported for the two tested media paths and presentation controls on this pairing. Not a codec/version range.
- **M05 and M08: PARTIAL** overall. The tested routes and independent keyboard flow work. Physical responsiveness, a keyboard-only user's experience and actual screen-reader speech remain separate evidence. **M10:** contributes controlled recovery cases, not a claim about all errors. **M11:** the overall visual approval supports the combined interface on this street, alongside the earlier building and street reviews. It does not establish readability on every device.
- No change to Decision 00. Retain account ownership, independent DOM media controls, revocable world work, lazy optional imports and deliberate gaze/activation as reuse candidates. Do not ship the lab, measurement hooks, review films, one-block limit or this diagnostic as a release. No production packaging, hardware benchmark or Phase 4 approval follows from P05.
