# Phase 4 foundation report | Checkpoints A and B

**Checkpoint B accepted: the static movie directory and player.** `npm run build:client` emits the directory at `dist/client/index.html`. The verified account owns one native player across directory, details and fullscreen. There is no street in this payload. This is not an installed release.

[Checkpoint B results](#checkpoint-b--the-media-client) · [B reproduction](foundation/B-media/REPRODUCE.md) · [accepted consolidation plan](FOUNDATION_PLAN.md) · [F01 baseline receipt](foundation/F01-baseline/run.json) · [Phase 3 evidence index](VALIDATION_REPORT.md)

## Workstream tracker

Implementation and validation below refer to **Phase 4**, not to the prototypes available for reuse. Stop for review at each checkpoint. A pending review, missing device or historical pass is not a Phase 4 pass.

| Workstream | Implementation | Validation | Review | Status |
|---|---|---|---|---|
| F01: audit and consolidation plan | Audit, ownership decisions and baseline recorded | Non-live replay below; export reconciled | A accepted | Complete |
| F02: production shell and build boundaries | P06-derived production index; separate P01/P06 targets | Static inventory, eager/lazy graphs, root and prefix fixtures, original P06 byte control | B accepted | Complete |
| F03: session and Jellyfin integration | Shared account lifetime, verified identity, abortable auth and revision-scoped media authority | Restore, switch, late success/denial, role recheck and real restricted membership | B accepted | Complete |
| F04: DOM directory and playback | Paged directory, poster window, hash details, single native player | Built browser cases and private media trials below | B accepted | Complete |
| F05: optional world | Proposed: lazy street view of the same catalogue | Integrated enter/play/return/loss not tested | C pending | Not started |
| F06: generation and layout boundaries | Proposed: retain families, isolate replaceable planner | No new planner or extraction tested | C pending | Not started |
| F07: Workshop | Proposed: retain internal previews against shared rules | Baseline only; post-integration parity not tested | C pending | Not started |
| F08: automated engineering checks | Wired unit/browser and emitted graph checks extended for B | Local commands below; no hosted CI workflow yet | D pending | In progress |
| F09: foundation quality and accessibility checks | B storage, permission, focus return and no-renderer checks | Automated, not human keyboard, speech or motion-comfort qualification | D pending | In progress |
| F10: hardware benchmark workflow | Existing diagnostic identified; no new workflow | Physical Eco blocked; Balanced not tested | D pending | Not started |
| F11: documentation and readiness | Plan, B build recipe and receipts | Final install, documentation and export not tested | E pending | Not started |

## Checkpoint B | The media client

**What is ready:** sign in, page through permitted films, open details, play or resume, change tracks, use fullscreen and return to browsing without walking. The client reuses the SDK adapter and native player. Default login is in RAM; the opt-in record contains only `deviceId`, `serverId` and `token`. A world, official web client and diagnostic assets are not in the payload.

**Tested revision:** `3859732e9db7b7c78331c924fa4920a81fefb774`, not the later evidence-only commit. [Commands, file hashes and retry history](foundation/B-media/run.json) · [emitted module graph](foundation/B-media/client-build.json) · [live measurements](foundation/B-media/live.json) · [historical control replay](foundation/B-media/regressions.json). The [gate definitions](foundation/B-media/CHECKS.md) were committed before implementation.

| Gate | Evidence and result |
|---|---|
| B1: static entry and build separation | **PASS.** Seven files, 1,089,700 bytes. The detached checkout built the same index, scripts, CSS, notices and module inventory twice. They also matched the separate live-test build. Three eager scripts (entry, SDK transport, runtime); one lazy HLS script. No world modules in either graph. Negative in-memory builds importing the planner eagerly or lazily both failed as required. Root and `/family/web/` mounts exercised with HTTP fixtures. The prefixed production admin shortcut rechecked `Users/Me`; demotion blocked the shortcut. The dashboard page in that test was a fixture, not an installed dashboard. |
| B2: account and directory | **PASS on the tested cases.** The 33-film fixture displayed 24 rows, then nine, with at most four poster requests in flight. A short or duplicate page advances by consumed server rows, not distinct films. Empty is distinct from a malformed response. Same-ID metadata and artwork refresh, changed counts, slow/offline/denied states, failed image decode, focus return, and late old-account page/poster success and failure were checked. An unchanged old login record can be removed; a different record written while verification was pending survived. |
| B3: playback ownership | **PASS.** In the built root fixture a non-first movie decoded from a local reel. Back, another movie's details and fullscreen retained the same native element and play session. Track replacement reported the old stop before the new start. A held stop finished on the old binding even after a new login. In the prefixed fixture a pre-playing manifest 401 expired the account, 403 removed the denied film and 503 did neither. Real decoding and track evidence are separate below. |
| B4: Decision 00 | **PASS for these paths.** The opt-in/reload/logout fixture observed only auth-key get/set/remove calls and the three allowed fields; no residue after logout. Each of the five real application contexts observed five allowed storage calls, zero other storage calls, zero residual local/session/IndexedDB/cache/service-worker/OPFS entries and zero cookies after logout. Each saw zero external requests, renderer requests and WebGL/WebGPU attempts. These probes do not qualify untested APIs or the separate official client. |
| B5: real pairing | **PASS on Jellyfin server/web 12.4.0**, Chromium `156.0.8078.108` (Jelly Town), Firefox `159.0` (stock). The private qualified lab retained its original path, pristine stock entry and original synthetic signals. Reader B matched the same three permitted films in both clients; the restricted film and admin shortcut were absent. The observer served only the emitted static entry/assets in application contexts. The API, images, media, reporting and stock browser used the actual server. **No webroot was installed or replaced.** |

**Directory limits are intentional.** Filtering covers the current page, not all permitted movies. The DOM and artwork window are bounded; visited movie metadata can grow in RAM for the duration of a visit. Jellyfin does not give this client a transactional paged snapshot. An explicit refresh or detected incompatible page revokes the projection and its playback before rebuilding it. Ordinary page and details navigation do not stop the player. Cancelling a watched change prevents a stale UI update; it cannot undo a write Jellyfin already received.

### Real playback results

| Film and delivery | Initial decoded playback at 1x | Fresh app resume delta from stock-saved stop | Independent stock decode delta from the second app stop |
|---|---:|---:|---:|
| Direct, native MP4 | 721 frames / 30.020 s | 0.019 s | 0.122 s |
| Encode, second film, actual transcoded HLS | 720 frames / 30.051 s | 0.021 s | 0.163 s |

Both cases sought into the resume window and reported matching start, progress and stop for the same item, source and play session. Stock confirmed the saved positions and decoded within the predeclared 5 s tolerance. One new server encoder record corroborated MPEG-2 to H.264/libx264 HLS, independently of the playlist and segments.

A fifth live case resumed Encode at 97.162 s (stock saved 97.141 s). Decoded audio changed from **439 to 879 Hz** on the 440/880 Hz signals. At 100.799 s the showing track had timed synthetic cue 20. After Off, the video reached 102.003 s with no showing track. Four accepted starts, four matching stops and four accepted encoder releases preceded logout. No live screenshot, delivery URL, raw log, credential or private identifier is part of these receipts. The guarded stop closed the listener after the run.

### Regression checks, review images and limits

- Frozen install, dependency tree and strict types passed. **248/248 units** in 12 files; **38/38 built browser tests** (24 existing diagnostics plus 14 production cases). No dependency or lockfile change. Vite still warns that the lazy HLS chunk exceeds 500 kB. There is no hosted CI result or configured lint command.
- Both current P06 diagnostic modes built. A separate rebuild of the pinned historical P06 source matched its original seven-file tree SHA-256, `3ccb708d688444059f9be54fa51ff63a89cb99f62668c0ffa133346b9ca2f8ae`. The **new** seven-file tree is `6f3a43933d609a85267144c3617abddd5a67a0701955788b71ee727444353dd8`. `live.json` hashes only the six routable files (not notices); `client-build.json` inventories JavaScript. These are different digest domains.
- P02 retained 100 descriptors, two resource cycles, 201 exact gallery JPEGs and ten sheets. The P03 street Workshop **build** and graph checks passed. P05's 16 fixture cases and its separate phone/keyboard review passed; its fixture still deliberately refuses a non-first negotiation, and its review plays a **local reel**. B did not rerun the P03 survey, P04 benchmark or real P05/P06 installed trials. No historical baseline was changed.
- **Retry history:** an early combined regression run hit a busy preview port; the clean sequential run passed. Three earlier live attempts qualified the lab but blocked stock in Chromium: the final diagnostic identified an external HTTPS attempt. Firefox stock then matched the catalogue, but both independent stock decode/resume checks timed out. Binding the already pinned lab FFmpeg libraries to the test Firefox process enabled H.264. A pre-final build then passed the four original cases. Only the final byte-bound five-case run supplies the figures above. No destination guard was relaxed to admit an external fetch.
- [Directory](foundation/B-media/directory.jpg), [non-first movie details](foundation/B-media/details.jpg) and [390 x 844 directory](foundation/B-media/narrow.jpg): the real emitted app rendered with **synthetic HTTP and poster art**, no playback and no graphics context. [Capture receipt](foundation/B-media/capture.json). They show the media fallback, not a real library or a physical phone.

**Checkpoint B decision:** the reviewer replied "LGTM" to [PR #9](https://github.com/nikau-herewini/jelly-town/pull/9) as presented at `050ac80`. This accepts F02-F04 with the evidence and limits above. It does not qualify installation, rollback or upgrade of these bytes, a compatibility matrix, redistribution, physical Eco/Balanced, human keyboard-only use, a named screen reader or motion comfort. The optional street is a separate checkpoint.

## Checkpoint A | Baseline and reproduction

At `96d7591`, the existing prototypes passed their local checks and the P06 candidate matched the accepted seven-file payload. Checkpoint A changed no product code, tests, dependencies or historical baselines. [PR #8](https://github.com/nikau-herewini/jelly-town/pull/8) merged the accepted audit and sequence. The following baseline commands refer to that pinned revision, not to the new entry layout.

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
| [P01 restricted round trip](validation/P01-jellyfin/RESULTS.md), [P05 presentation](validation/P05-interaction/RESULTS.md) | On Jellyfin `12.4.0` and the named Chromium, restricted membership matched stock. Native MP4 and actual transcoded HLS advanced for 30 s in P01; stock resume was within 5 s. P05 preserved the native video and play session through fullscreen and WebGL loss. | There was no configured disposable lab at F01. B now has an independent restricted media/track replay above, not a fresh installed deployment or integrated-world run. |
| [P06 installed matrix](validation/P06-deployment/RESULTS.md) | Root and `/family/web/`, independent official login/logout, web rollback and same-pin reapply (32/32); stable-path `12.2.0` to `12.4.0` forward migration (17/17). | No fresh installation or upgrade at F01. Relocation lost three library IDs, including in a same-version control. Do not treat a working dashboard as successful state preservation. Broader versions, Docker packaging and public redistribution remain unqualified. |
| [P02 gallery review](validation/P02-buildings/REVIEW.md), [P03 street review](validation/P03-streets/REVIEW.md), [P05 interaction review](validation/P05-interaction/REVIEW.md) | Historical overall visual approvals. Five families and 15 recipes produced 98 mass/roof signatures; deterministic reconstruction does not guarantee address permanence, variety for every library or final cozy quality. | No new human visual verdict, keyboard-only, named screen-reader or motion-comfort run. Automated focus and AX checks are not these tests. |
| [P04 original results](validation/P04-world/RESULTS.md), [reference procedure](validation/P04-world/REPRODUCE.md) | The synthetic world bounds local work. Historical first-capture p95 was 108.7-128.5 ms on SwiftShader. The directory and lightweight plan still grow. | **Physical Eco BLOCKED; Balanced NOT TESTED.** No verified foreground physical integrated GPU here. Prepare the same workload for a device operator; record actual adapter, power, density and conditions. No general 20,000-film performance claim. |

Retain adverse cases as regression inputs. [P01](validation/P01-jellyfin/RESULTS.md) initially got zero HLS frames, selected the wrong audio and missed a transient non-auth write in an empty-store snapshot. [P03](validation/P03-streets/HISTORY.md) exposed a late decode rejection after a catalogue change. [P04](validation/P04-world/HISTORY.md) records failed trials as well as final receipts. None of these historical failures was erased or counted as a new F01 failure.

**Checkpoint A decision:** the reviewer replied "LGTM" to proceeding to B on the [proposed basis](FOUNDATION_PLAN.md) at `75c87ea`. Approval covers the plan and non-live baseline only, not the integrated product, hardware or release.
