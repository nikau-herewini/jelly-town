# Phase 3 technical validation report

## Executive summary

**Intake only. No prototype has run.** The inspected revision is `b9e3ea53b6f1c37af5f3c2c5d63644f732fc624d` (the Phase 2 baseline). It contains 19 tracked files: project instructions, licence and product/technical specifications. There is no application, lockfile, test harness, visual baseline or benchmark to run. The evidence below concerns the test environment, not the product.

- **Validated architectural assumptions:** none yet. **Failed assumptions:** none demonstrated.
- **Current gate:** approval of the [P01 experiment](validation/P01-jellyfin/EXPERIMENT.md), then qualification of a disposable server, transcoder, accounts and fixtures. No Jellyfin installation or account was accessed during intake.
- **Phase 4:** not ready. Neither integration with Jellyfin nor compliance of an installed application with Decision 00 has been demonstrated.

## Progress tracker

| Prototype | Implementation | Validation | Human review | Overall status |
|---|---|---|---|---|
| P01 — Jellyfin Connectivity | Pending | Pending | Pending | Pending |
| P06 — Drop-in Deployment | Pending | Pending | Pending | Pending |
| P02 — Building Laboratory | Pending | Pending | Pending | Pending |
| P03 — Street Laboratory | Pending | Pending | Pending | Pending |
| P05 — Media Interaction | Pending | Pending | Pending | Pending |
| P04 — World Benchmark | Pending | Pending | Pending | Pending |

The tracker describes workflow, not test results. All prototype criteria are **NOT TESTED**. For each run record criterion ID, applicability, commit and versions, inputs, command/steps, expected vs observed, retries, evidence and follow-up. Use PASS, FAIL, PARTIAL, BLOCKED or NOT TESTED. Identify out-of-milestone checks with a reason; a partial, inapplicable or missing test is not a pass. Keep fixture, real-server, human review and physical-hardware results separate.

## Environment inventory: observed, not qualified

Read-only preflight on 2026-11-30 UTC. No project dependencies installed, media decoded or frame times measured.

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

The [Phase 2 decisions](TECHNICAL_DECISIONS.md) settle choices described as open in the older [product decision record](DECISIONS.md). No product conflict identified. Acceptance of T01-T20 is not compatibility evidence. Investigating watched status and supported tracks in P01 does not promote advanced playback controls into v0.1. The five suggested cinema families still need confirmation **before P02**, not before P01.

| Open risk from the [validation plan](VALIDATION_PLAN.md) | Evidence still needed |
|---|---|
| Critical: permission-safe media round trip | P01: compare actual account-scoped IDs, frames, reports and resumed position with the stock client. P05: preserve that session through presentation changes. |
| Critical: replacement, prefixed URLs and official administration | P06: actual root/prefix/proxy deployment, dashboard including lazy navigation, independent sessions, licences, upgrade and rollback. A connectivity UI cannot pass A01. |
| High: repetitive or incoherent architecture | P02: shared pure generator and optional Three.js renderer; fixed batch of at least 100 cases, structural checks and human silhouette/eye-level review. P03: street composition. |
| High: inaccessible streets or excessive relocation | P03: canonical versioned descriptors, graph plus swept-clearance checks, permutations and measured relocation with no saved placement history. |
| High: unbounded render/decode cost | P04: compare total catalogue to active detail, warmed return cycles, frame percentiles and cold startup on named hardware. 20,000 is a scale claim gate, not a requirement to start P01. |
| High: loss of the non-3D media path | P01/P05: direct directory-to-player flow; P05 tests keyboard access, kinematic movement/capture, renderer failure and player continuity. |

## Prototype results and evidence

**P01:** [predeclared experiment, gates and evidence to collect](validation/P01-jellyfin/EXPERIMENT.md). Implementation, real-server tests, automated tests and runtime privacy audit have not started. No supported SDK/server/browser pairing established. **P06, P02, P03, P05, P04:** no implementation, runs or review verdicts. Their full measurable criteria remain in the validation plan, unchanged. Review each prototype before advancing to the next.

Keep redacted run records under `docs/validation/<prototype>/`. Include fixture aliases and provenance, exact versions, commands, measured values and failures. Keep large generated media, credentials, raw traces, server data and token-bearing URLs out of version control. Record unavailable observations explicitly.

## Architecture changes and Phase 4 recommendations

No revision proposed or accepted; no decision upgraded to validated. There is no prototype code to retain, refactor or discard. The first candidate for reuse is the SDK adapter and its session/player contracts **if** P01 supports them; the diagnostic UI and server setup are experiments. Defer production foundations, install guidance and compatibility claims until the corresponding evidence and reviews exist.
