# Phase 3 technical validation report

## Executive summary

**P01 supports the movie round trip on one named pairing:** a locally built static client using SDK `1.0.2`, Chromium `156.0.8078.108` and an unmodified Jellyfin `12.4.0` server. Restricted library membership matched the stock client for both readers. Both direct MP4 and an actual software video transcode decoded for 30 s and resumed in the stock player within the 5 s gate. No additional production service or non-auth application storage was needed on this path.

- [P01 results and limits](validation/P01-jellyfin/RESULTS.md) · [measured run](validation/P01-jellyfin/run.json) · [reproduce](validation/P01-jellyfin/REPRODUCE.md). Real-server, injected failure and unit evidence are identified separately.
- Initial HLS delivery failed despite successful server encoding; an audio selection also silently played the wrong track. The fixes and reruns are part of the evidence, not grounds to claim general codec or client compatibility.
- [P06 results and limits](validation/P06-deployment/RESULTS.md) · [installed matrix](validation/P06-deployment/run.json) · [reproduce](validation/P06-deployment/REPRODUCE.md). The intact nested official client worked at `/web/` and `/family/web/` with independent authentication. A Jelly Town logout is not an official dashboard logout. Web rollback and same-pin reinstall/reapply passed. A real 12.2.0 to 12.4.0 upgrade preserved the tested state at unchanged data paths; moving the data directory made three stock library IDs disappear, including in a same-version control. No production bundle is cleared for redistribution.
- [P02 results](validation/P02-buildings/RESULTS.md) · [visual review atlas](validation/P02-buildings/REVIEW.md) · [measurements](validation/P02-buildings/run.json). The 100 fixed buildings passed structural and descriptor checks. Fifteen recipes produced 98 mass/roof geometries; two exact silhouette pairs repeat. Identical counts on two SwiftShader gallery cycles establish bounded preview reuse on that runner, not GPU performance or meaningful visual variety.
- [P03 results](validation/P03-streets/RESULTS.md) · [street-level review](validation/P03-streets/REVIEW.md) · [run receipt](validation/P03-streets/run.json). Every synthetic entrance was reachable (250/250 full, 215/215 restricted). Spare-pair add/remove caused no unrelated relocation, but adding a ninth Crime film moved eight Romance neighbours. Rebuilding for the restricted catalogue moved 209 of 215 surviving films. Repeatability is not address permanence.
- [P05 results](validation/P05-interaction/RESULTS.md) · [real restricted playback](validation/P05-interaction/live.json) · [review card](validation/P05-interaction/REVIEW.md). Direct and transcoded HLS retained their video and play session through fullscreen and real WebGL loss. The default keyboard directory played a non-first movie with zero Three chunks or WebGL attempts. Human input and visual review are separate.
- **Checkpoint:** P01, P06, P02, P03 and P05 were accepted at review (PRs #2 through #6). The P02, P03 and P05 reviews gave overall approval, not individual ratings. **P04 is in progress; Phase 4 is not ready.**

## Progress tracker

| Prototype | Implementation | Validation | Human review | Overall status |
|---|---|---|---|---|
| P01 — Jellyfin Connectivity | Bounded experiment complete | Named pairing measured | Accepted | Complete |
| P06 — Drop-in Deployment | Bounded experiment complete | Named installations measured; see limits | Accepted | Complete |
| P02 — Building Laboratory | Bounded experiment complete | 100 synthetic cases measured | Accepted overall; no plate-by-plate verdicts | Complete (see limits) |
| P03 — Street Laboratory | Bounded experiment complete | Five synthetic snapshots and six edits; clean replay | Accepted overall; no separate cohesion or orientation findings | Complete (see limits) |
| P05 — Media Interaction | Bounded experiment complete | Synthetic street and restricted real media measured | Integrated visual review accepted overall; human keyboard-only and screen-reader use not tested | Complete (see limits) |
| P04 — World Benchmark | [Protocol fixed](validation/P04-world/EXPERIMENT.md) | Not tested | Pending | In progress; reference hardware required |

The tracker describes workflow; see the criterion results for evidence. P04 remains **NOT TESTED**. For each run record criterion ID, applicability, commit and versions, inputs, command/steps, expected vs observed, retries, evidence and follow-up. Use PASS, FAIL, PARTIAL, BLOCKED or NOT TESTED. Identify out-of-milestone checks with a reason; a partial, inapplicable or missing test is not a pass. Keep fixture, real-server, human review and physical-hardware results separate.

## Historical environment inventory (before P01)

Read-only preflight on 2026-11-30 UTC at `b9e3ea5`: 19 tracked files, no application, lockfile or test harness. These observations describe intake, not the later qualified lab.

| Area | Observation | Consequence |
|---|---|---|
| Execution | Unprivileged amd64 container, Debian 12, Linux `6.12.115+deb13.1-amd64`. AMD Ryzen 7 5700U, 16 logical CPUs visible; `/proc/meminfo` reports 62,655,712 KiB. | Shared host resources, not a dedicated reference laptop. Power, thermals and physical display unknown. |
| Build/test | Node `24.22.3`, npm `11.19.1`, Git `2.39.5`. No project packages, scripts or CI configuration. `tsc`, Vite, Vitest and Playwright CLIs not on PATH. | Install and lock only P01 dependencies after approval. Vite transpilation will not replace strict type-checking. |
| Browser | System Chromium `156.0.8078.108`; controlled Chromium reports major 156, 1280 x 800 CSS px, DPR 1. MediaSource present; `canPlayType` reports `probably` for MP4 H.264/AAC and `maybe` for HLS. | A browser is available for inspection. These are format hints, not direct-play or HLS evidence. No second engine qualified. |
| Rendering | On a blank page, WebGL 2 context creation succeeded. Unmasked renderer: ANGLE, Vulkan 1.3.0, SwiftShader Device (Subzero). No `/dev/dri` or `/dev/nvidia0`. No Jelly Town graphics preset. | Software rendering only in this probe. The named integrated-GPU P04 gate cannot be met here. It needs physical hardware, power/driver details and the plan's repeated 1280 x 720, DPR 1 runs. |
| Real-server lab | No local Jellyfin, FFmpeg or ffprobe executable on PATH; no Docker/Podman CLI or local Docker socket. `dpkg-deb`, `gpgv` and `sha256sum` available. | Official Bookworm packages are candidates for user-local extraction, **not** an installed or verified server. Several shared libraries are not registered locally. See the P01 entry conditions. |

To reproduce the inventory: `git ls-files`, `git rev-parse HEAD`, `uname -srm`, `lscpu`, `nproc`, `grep MemTotal /proc/meminfo`, `node --version`, `npm --version`, `npm ls --depth=0 --offline`, `chromium --version` and `command -v` for each named CLI. In a blank browser page, inspect `innerWidth`, `innerHeight`, `devicePixelRatio`, `canvas.getContext('webgl2')` and its `WEBGL_debug_renderer_info` unmasked renderer. Probe a new video element with MIME strings `video/mp4; codecs="avc1.42E01E, mp4a.40.2"` and `application/vnd.apple.mpegurl`. Record the actual browser used for each subsequent run; do not carry these measurements over to another runner.

## Specification review and technical risks

[Decision 00](../PRD.md) governs. The accepted design is one static client and one unmodified Jellyfin installation. Jellyfin owns persistent media state. A session owns the authorised catalogue, requests and native player; only an explicitly remembered, installation-bound login can survive locally. The DOM media path must not require walking, world generation or WebGL. Ordinary HTTP caching is not a source of application state.

Vite bundles the strict TypeScript client, React DOM interface and plain CSS. The Jellyfin SDK stays behind the media adapter. The optional world consumes descriptions, not server DTOs: canonical authorised inputs, versioned rules and named samples determine plots and architecture. Progress and favourites do not. A lightweight plan covers the library; vanilla Three.js/WebGL 2 materialises only active detail. Kinematic movement uses descriptor bounds. Losing the world must not stop the native player. Workshop will reuse the generator and renderer without shipping its fixtures in the client.

The [Phase 2 decisions](TECHNICAL_DECISIONS.md) settle choices described as open in the older [product decision record](DECISIONS.md). No product conflict identified. Acceptance of T01-T20 is not compatibility evidence. Investigating watched status and supported tracks in P01 does not promote advanced playback controls into v0.1. P02's confirmed families are Art Deco, Futuristic, Gothic, Storybook cottage and Industrial; the [experiment](validation/P02-buildings/EXPERIMENT.md) fixes their inputs before testing.

| Open risk from the [validation plan](VALIDATION_PLAN.md) | Evidence still needed |
|---|---|
| Critical: permission-safe media round trip | P01 supports this for the tested pairing, codecs, fixtures and graceful stop. P05 preserved the same video/source/session through the tested presentation changes and confirmed saved positions with stock. |
| Critical: replacement, prefixed URLs and official administration | P06 exercised real root/prefix/proxy deployment, lazy official administration and independent sessions. See P06's version-transition evidence and limits. Exact-source and licence clearance remain release gates. |
| High: repetitive or incoherent architecture | P02: 100 fixed descriptors and both image sets measured. The reviewer accepted the gallery overall; per-plate picks and ratings remain unrecorded. P03: street composition. |
| High: inaccessible streets or excessive relocation | P03: designated routes and order equality passed. Compact group reservations cause measurable displacement on overflow and large membership changes. The survey was accepted overall. P05 tested actual movement/contact on a small street, not on every generated layout or device. |
| High: unbounded render/decode cost | P04: compare total catalogue to active detail, warmed return cycles, frame percentiles and cold startup on named hardware. 20,000 is a scale claim gate, not a requirement to start P01. |
| High: loss of the non-3D media path | P05 measured an independent keyboard path, genuine lock/unlock, creation failure, context loss, stale work and a healthy return to the same street. Human keyboard and screen-reader evidence is still missing. |

## Prototype results and evidence

**P01:** [predeclared gates](validation/P01-jellyfin/EXPERIMENT.md) and [criterion-by-criterion results](validation/P01-jellyfin/RESULTS.md). Primary evidence for M01 and the real-media portion of M07; contributions, not blanket passes, for A02-A04, A07, M04 (art input only) and M10. P01 alone supplies no result for A01, fullscreen/return or P04 performance.

**P06:** [predeclared protocol](validation/P06-deployment/EXPERIMENT.md) and [criterion results](validation/P06-deployment/RESULTS.md). Primary installed evidence for A01/A05 and part of distribution gate E; contributions to A02, A06 and A07. The dashboard is the matching unmodified client, not a Jelly Town admin API.

**P02:** [predeclared cases](validation/P02-buildings/EXPERIMENT.md), [criterion results](validation/P02-buildings/RESULTS.md), [earlier failures](validation/P02-buildings/HISTORY.md) and [review sheets](validation/P02-buildings/REVIEW.md). The isolated building portion of M09 passed for the named inputs/runtimes. M03/M04 and the P02 contribution to M11 remain partial. Original art, absent metadata and real renderer resources were checked without accessing Jellyfin. No walkable street or performance measurement.

**P03:** [protocol](validation/P03-streets/EXPERIMENT.md), [criterion results](validation/P03-streets/RESULTS.md), [prior failure](validation/P03-streets/HISTORY.md) and [visual review](validation/P03-streets/REVIEW.md). M09 passed for these synthetic inputs on the named runtimes. M02/M05 are partial: measured access to every door stop and agreement with the map do not establish a coherent human experience or responsive first-person movement. No live Jellyfin or hardware run.

**P05:** [protocol](validation/P05-interaction/EXPERIMENT.md), [criterion results](validation/P05-interaction/RESULTS.md), [failure ledger](validation/P05-interaction/HISTORY.md) and [six-view review](validation/P05-interaction/REVIEW.md). M06 and M07 are supported for the tested street/browser/media; M05/M08 and M10 remain partial. For M11 the reviewer accepted the combined interface overall, without separate findings. No human accessibility or release verdict.

**P04:** no run or review verdict. Its named integrated-GPU benchmark still requires a suitable device.

Keep redacted run records under `docs/validation/<prototype>/`. Include fixture aliases and provenance, exact versions, commands, measured values and failures. Keep large generated media, credentials, raw traces, server data and token-bearing URLs out of version control. Record unavailable observations explicitly.

## Architecture changes and Phase 4 recommendations

No change to Decision 00 is needed for this experiment. Keep the media contracts, session-owned adapter/player, guarded fetches and wired regressions as **reuse candidates**, not release code. The page-size-one UI, private lab and measurement hooks are not production dependencies. See [specific refactoring and residual risks](validation/P01-jellyfin/RESULTS.md#reuse-and-debt). Defer installation guidance, broader compatibility and production integration until the corresponding experiments and reviews pass. For P02, retain the shared descriptor, named samples and independent geometry checks. Keep the capture UI and its per-part rendering outside the installed client. For P03, retain the cheap shared frontage projection, continuous route oracle, signed index and epoch-guarded publication. Do not adopt compact slot packing as a guarantee of fixed addresses. Do not promote the Workshop renderer or viewport timings into a release performance claim. For P05, keep the session-owned native player independent from world lifetime, and keep the DOM entry as the default path. Do not adopt the diagnostic's one-block limit, harness, or synthetic practice reel as a production requirement.
