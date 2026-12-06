# Phase 4 foundation report | Checkpoint A

**F01 baseline established; consolidation plan awaiting review.** The existing client, Workshop, interaction harness and benchmark build and pass their local checks at `96d7591`. The P06 static candidate matches the accepted seven-file payload byte for byte. This is a baseline for change, not validation of an integrated application. No production code, tests, dependencies or historical baselines were changed.

[Consolidation proposal](FOUNDATION_PLAN.md) · [F01 command results, inventories and receipt hashes](foundation/F01-baseline/run.json) · [Phase 3 evidence index](VALIDATION_REPORT.md)

## Workstream tracker

Implementation and validation below refer to **Phase 4**, not to the prototypes available for reuse. Stop for review at each checkpoint. A pending review, missing device or historical pass is not a Phase 4 pass.

| Workstream | Implementation | Validation | Review | Status |
|---|---|---|---|---|
| F01: audit and consolidation plan | Audit, ownership decisions and baseline recorded | Non-live replay below; export reconciled | A pending | Ready for review |
| F02: production shell and build boundaries | Proposed: evolve P06 entry | New static payload not tested | B pending | Not started |
| F03: session and Jellyfin integration | Proposed: consolidate existing account scope | Integrated restore/switch/denial not tested | B pending | Not started |
| F04: DOM directory and playback | Proposed: paged catalogue, one native player | Integrated media round trip not tested | B pending | Not started |
| F05: optional world | Proposed: lazy street view of the same catalogue | Integrated enter/play/return/loss not tested | C pending | Not started |
| F06: generation and layout boundaries | Proposed: retain families, isolate replaceable planner | No new planner or extraction tested | C pending | Not started |
| F07: Workshop | Proposed: retain internal previews against shared rules | Baseline only; post-integration parity not tested | C pending | Not started |
| F08: automated engineering checks | Proposed: wired unit, graph, build and browser checks | No CI workflow at intake | D pending | Not started |
| F09: foundation quality and accessibility checks | Proposed: storage, permission, keyboard, focus, speech and reduced-motion checks | No integrated or human results | D pending | Not started |
| F10: hardware benchmark workflow | Existing diagnostic identified; no new workflow | Physical Eco blocked; Balanced not tested | D pending | Not started |
| F11: documentation and readiness | Initial plan/report only | Final install, documentation and export not tested | E pending | Not started |

## Baseline and reproduction

- **Source:** clean `main = origin/main = 96d75918991dee085dd4bbf4f7d7ecf37f5bb623` at intake; tree `6e62deaeb6177f4bd3b49fc4ccd4ffa53bf79336`. No staged, unstaged or untracked non-ignored paths. A fresh detached worktree at that revision remained clean after testing. Generated outputs stayed separate from the original evidence.
- **Export comparison:** `jelly-town-phase-3-validation.zip`, SHA-256 `ec6ec7f430bc2adb9c182298c985c8557b02a9342a916dcc940004288f172d9b`. Compared archive members with `git ls-tree`/Git blobs, including seven executable files. All 545 matched; all 653 entries of `SHA256SUMS` verified. Of 654 archive files, 109 are export-only. The completion summary, acceptance matrix and technical handoff describe the same historical evidence; they do not supply new implementation or close the hardware gate.
- **Method:** three read-only reviews covered session/playback, generation/world and build/evidence. Findings in the plan were checked against the source and receipts. Only commands run on the clean revision count in the fresh baseline.
- **Runner (2026-12-06 UTC replay):** unprivileged Debian 12 x86_64, shared Ryzen 7 5700U; Node `24.22.3`, npm `11.19.1`, lockfile v3. TypeScript `7.0.2`, Vite `8.4.0`, Vitest `5.1.2`, Playwright `1.65.1`, system Chromium `156.0.8078.108`. World runs used WebGL 2 via ANGLE/SwiftShader, not the host's physical GPU. No real Jellyfin was contacted. The fresh install verifies lockfile reproducibility, not a security or licence audit.

Run from the repository root on the named toolchain with system Chromium available. Use a **new worktree**: the prototype builds replace their own `dist/` directories. The P01 preview needs its loopback port free. No live-server variable, credentials or media are required.

```sh
git worktree add --detach ../jelly-town-f01-replay 96d75918991dee085dd4bbf4f7d7ecf37f5bb623
cd ../jelly-town-f01-replay
set -e
umask 077
ulimit -c 0
npm ci --no-audit --no-fund
npm ls --depth=0 --offline
npm run typecheck
npm test
npm run build:client
npm run test:browser
npm run build:p06:fallback
npm run build:p06
node tools/p06/lab/web.mjs audit
npm run test:p05
npm run test:p05:review
npm run test:p03
npm run test:p03:survey
npm run test:p02
node tools/p03/check-regressions.mjs
npm run test:p04
git status --short
```

`test:p05:review` consumes the six images from `test:p05`. Keep the regular P06 build last among the two P06 modes. The P03 comparison consumes the built street inventory, the P02 replay and the regular P06 tree. `web.mjs audit` only inspects candidate files. None of these commands installs a client into Jellyfin. There is no configured lint or CI result to report.

## What ran at F01

| Fresh check | Result and boundary |
|---|---|
| Frozen install, dependency tree, strict types, unit tests | PASS. All declared top-level versions present; **189/189 in 12 files**, including source-boundary, adapter, player, geometry and walk tests. |
| P01 build and P01/P06 built-browser fixtures | PASS. **24/24** (22 P01, two multi-step P06). Included held old-account page/poster/player, 401 vs 403, opt-in restore, poster fallback, prefix/admin shortcut and hash navigation. HTTP fixtures, not stock Jellyfin. |
| P06 official and fallback builds | PASS. Regular candidate: **7 files, 1,085,169 bytes**, tree SHA-256 `3ccb708d688444059f9be54fa51ff63a89cb99f62668c0ffa133346b9ca2f8ae`. Relative index, CSS, runtime, app, SDK transport, lazy HLS, notices. No Three.js or diagnostic files. The six emitted dependency notices are not release clearance. |
| P02 building Workshop | PASS. 100 descriptors, zero final structural errors; 20 intended single-field edits isolated to one family. Two resource cycles, 201 JPEGs and ten sheets match the historical checks. [Family lineup](validation/P02-buildings/gallery/lineup.jpg). |
| P03 street Workshop and survey | PASS. Five plan digests unchanged. Designated door stops reachable: 250/250 full, 215/215 restricted. Spare-capacity add/remove moved no shared films; a ninth Crime film displaced eight Romance neighbours. **Changing the catalogue from 250 to 215 moved 209 of 215 survivors**. The five survey photos and seven maps match the accepted survey. [Crossing](validation/P03-streets/survey/assets/blocks-crossing.jpg). |
| P05 interaction and separate review build | PASS. 28 walk tests (already in the unit total), **16/16 built fixture cases**, including input, context loss, late poster/import and no-graphics focus recovery. Non-first-film keyboard negotiation hit the fixture's deliberate **415**, not a working stream. Review build: touch-emulated gallery and keyboard Stop/Back with an advancing **local reel**, not real Jellyfin. |
| P04 benchmark | PASS for local model and built software route. Four sizes from 100 to 20,000, all full keys reconciled, **12/12 cold cases**. Five settled returns per size. Peak 13 detailed cinemas and 66.6 MiB **estimated** texture/bitmap residency, not VRAM. Each size decoded 42 local fullscreen frames during the measured quiet interval with zero world frames/calls/uploads. Across the 12 eligible circuits, medians 22.4-24.5 ms, p95 **111.4-135.7 ms**. No physical frame-rate conclusion. All eight photographs match the earlier set; [20,000-film far stop](validation/P04-world/plates/20000-far.jpg). |

**Differences and warnings:** no failed local command or assertion. Vite warned about chunks over 500 kB (including lazy HLS and diagnostic graphics); this is not proof of eager loading. In P05, the two arrival plates matched; the four preview/details plates were not byte-identical. The observed door poses differed between runs. Both runs reached the intended movie; this is not a pixel-stability pass. [Fresh normal details](foundation/F01-baseline/p05-normal-details.jpg) · [accepted Phase 3 views](validation/P05-interaction/REVIEW.md). No golden was updated. Receipt hashes identify this run; elapsed times, poses and transient peaks are not expected to hash identically on replay.

### Additional observation: built P06 before integration

[Directory screenshot](foundation/F01-baseline/p06-directory.jpg) · [details screenshot](foundation/F01-baseline/p06-details.jpg) · [storage and asset receipt](foundation/F01-baseline/p06-observation.json)

This was a one-off observation, **not** an extra Playwright suite. It used the loopback [P05 synthetic server](../tools/p05/fixture-server.mjs), its [browser helpers](../tools/p05/fixture-browser.mjs) and the [P01 before-start probe](../tools/p01/audit.mjs). In a fresh context (1280 x 800, DPR 1, reduced motion, graphics refused), serve `/web/index.html` and `/web/p06-assets/*` from `dist/p06`; all API responses are fixtures. Sign in as fixture reader A without Remember, open the first decoded poster/details, sign out, sign in as restricted reader B with Remember, reload, then sign out.

- A saw page one of three, **one movie per page**, and a separate details card. B saw its permitted row, not A's first film. Only the index, CSS and three non-HLS scripts were requested from `/web/`; no foreign request or observed WebGL attempt. No official tab or media delivery was exercised in this observation.
- Directory/details had zero local entries. Opt-in and verified restore each had one record with exactly the field names `deviceId`, `serverId`, `token`. Logout left zero. The wrapped application calls were six auth-key reads, one set and two removes. At all five observations: zero session storage entries, IndexedDB databases, Cache Storage caches, registrations, OPFS entries and cookies. No secret values recorded. This records these paths and probes only, not every possible storage access or server write.

## Historical evidence that must not be counted as a fresh pass

| Evidence | What it supports | What remains open |
|---|---|---|
| [P01 restricted round trip](validation/P01-jellyfin/RESULTS.md), [P05 presentation](validation/P05-interaction/RESULTS.md) | On Jellyfin `12.4.0` and the named Chromium, restricted membership matched stock. Native MP4 and actual transcoded HLS advanced for 30 s in P01; stock resume was within 5 s. P05 preserved the native video and play session through fullscreen and WebGL loss. | No configured disposable `P01_LAB` at F01. Requalify the integrated production entry on restricted accounts; verify selected tracks, real frames, stopped/progress and stock resume, not only successful requests. |
| [P06 installed matrix](validation/P06-deployment/RESULTS.md) | Root and `/family/web/`, independent official login/logout, web rollback and same-pin reapply (32/32); stable-path `12.2.0` to `12.4.0` forward migration (17/17). | No fresh installation or upgrade at F01. Relocation lost three library IDs, including in a same-version control. Do not treat a working dashboard as successful state preservation. Broader versions, Docker packaging and public redistribution remain unqualified. |
| [P02 gallery review](validation/P02-buildings/REVIEW.md), [P03 street review](validation/P03-streets/REVIEW.md), [P05 interaction review](validation/P05-interaction/REVIEW.md) | Historical overall visual approvals. Five families and 15 recipes produced 98 mass/roof signatures; deterministic reconstruction does not guarantee address permanence, variety for every library or final cozy quality. | No new human visual verdict, keyboard-only, named screen-reader or motion-comfort run. Automated focus and AX checks are not these tests. |
| [P04 original results](validation/P04-world/RESULTS.md), [reference procedure](validation/P04-world/REPRODUCE.md) | The synthetic world bounds local work. Historical first-capture p95 was 108.7-128.5 ms on SwiftShader. The directory and lightweight plan still grow. | **Physical Eco BLOCKED; Balanced NOT TESTED.** No verified foreground physical integrated GPU here. Prepare the same workload for a device operator; record actual adapter, power, density and conditions. No general 20,000-film performance claim. |

Retain adverse cases as regression inputs. [P01](validation/P01-jellyfin/RESULTS.md) initially got zero HLS frames, selected the wrong audio and missed a transient non-auth write in an empty-store snapshot. [P03](validation/P03-streets/HISTORY.md) exposed a late decode rejection after a catalogue change. [P04](validation/P04-world/HISTORY.md) records failed trials as well as final receipts. None of these historical failures was erased or counted as a new F01 failure.

**Checkpoint A decision requested:** proceed to B using the existing drop-in entry and shared player, or revise the [plan](FOUNDATION_PLAN.md). B-E have not started. No installation, new ZIP or Phase 5 work is authorised by this report.
