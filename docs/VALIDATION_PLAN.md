# Technical validation plan (P01-P06)

**Phase 2 design deliverable for Phase 3 execution. Status: planned, not run.** No prototype, installation, benchmark or release claim is authorised by this document alone. Obtain explicit approval and a suitable test environment before execution. [Product acceptance](ACCEPTANCE_CRITERIA.md) and PRD §2 govern. The numeric tolerances below are experimental gates for repeatable comparisons, not new product guarantees. Record them before testing; explain any revision rather than moving a threshold after an unfavourable result.

## Risk and order

| Priority | Assumption at risk | Consequence if false | Evidence gate |
| --- | --- | --- | --- |
| Critical | SDK, authenticated media delivery and progress work on an unmodified server for restricted users | Cannot deliver a trustworthy media client | P01, P05 |
| Critical | A real prefixed drop-in can retain matching official administration and roll back safely | Do not recommend replacement or distribute an unverified install recipe | P06 |
| High | Independently authored component families produce consistent, distinctive cinemas | A street of valid but repetitive boxes misses the product | P02, P03 |
| High | Deterministic grouping and template extensions stay walkable without saved history | Moving or unreachable titles undermine spatial discovery | P03 |
| High | Optional generation, decoding and GPU activity remain bounded on ordinary hardware | Poor startup, frame stalls or interrupted playback | P04, P05 |
| High | Non-3D input and media flows survive failed capture/context/session transitions | Users lose access to their media | P01, P05 |

**Suggested execution:** P01 → early P06 → P02 → P03 → P05 → P04. P02 can proceed independently of server work. Run a small P04 smoke route as soon as a street exists; the full 20,000-building run is a long-term claim gate, not a prerequisite for a movie-slice prototype. Re-run P06 on the actual release payload before providing install instructions. Failed blockers redirect work to the affected design; they do not permit an extra backend or persistence.

## Shared evidence rules

Use licensed synthetic content and named test accounts; never experiment on a production library. Pin the server, official web distribution, SDK, build revision, generator/rule versions, fixture manifest and browser version. Record OS, device/GPU/driver, RAM, viewport/DPR, power state, network/bitrate/transcode settings, cold vs warm conditions and any unavailable metric. Use independent browser contexts for accounts. Keep ordinary browser HTTP caching distinguishable from prohibited application caches. Store only redacted evidence; no tokens, passwords, private media or credentialed URLs in artifacts.

Record **pass/fail/blocked/not applicable** per criterion: environment, steps, expected, observed, retries and follow-up. A request with status 200 but the wrong content, a mocked player timer, a software-rendered CI frame rate or an absent hardware test is not a pass. Report a blocked criterion rather than weakening a permission/storage rule.

## P01 - Jellyfin connectivity and media round trip

**Assumption and affected decisions:** T01, T03, T04, T10, T13, T19. The official SDK and a browser player can authenticate, browse authorised movies, fetch artwork, stream and report real progress without a service or non-auth storage. Primary evidence for M01 and the real-server portion of M07. Contributes media-path evidence to A02-A04, A07, M04 (artwork only) and M10. P06, not this connectivity UI, gates A01.

**Smallest useful scope/environment:** one disposable unmodified server with its matching official web client, a verified transcoder and two users with different library access. Include a shared playable movie, an account-restricted movie and a missing-poster case. Use licensed clips of sufficient length (e.g. 5 minutes) to test seek/resume without crossing configured watched thresholds. Use a native-compatible source and a source/profile that deliberately requires permitted video transcoding. Start in one real desktop browser; repeat transport checks on a second engine before claiming that pairing. Use a minimal authorised test UI, not a generated world.

**Expected result and measurable gates:**

1. Resolve installation identity, log in and page movies with a small test page size to force at least two pages. Reconcile every expected accessible ID with the official client; zero forbidden IDs in results shown, artwork requests, search or descriptors. Decode at least one real poster and show a placeholder for the missing one. Count matched primary tags/BlurHashes; no coverage percentage assumed.
2. Run memory-only login then reload: no restored app session. Repeat with explicit opt-in: only the necessary auth record survives, server binding and `Users/Me` are verified, no prior UI/world state survives. Revoke the token and test logout during network loss. Local auth is cleared on logout/invalidity; do not report successful remote revocation on network failure.
3. Switch accounts while an old page and artwork request are held. Release both after the switch. Zero previous-user rows, images, selections or in-flight updates visible to the new account. Test 401, 403, empty library and slow network without privilege escalation.
4. For both direct and transcoded paths, confirm actual advancing frames/time for at least 30 seconds. Check the observed play method and, for HLS, successful authorised segment delivery beyond the manifest. Pause, seek to a known position, resume and stop. Observe the start/progress/stop sequence for the correct item/source/session. In the official client, resumed position after graceful stop should be within 5 seconds of the reported stop position under the test server's resume policy. Record startup time against the PRD's favourable-condition target; isolate server encode delay.
5. Inspect destinations, credentials handling, storage and resulting Jellyfin state. No third-party requests, administrative API keys, invented writes, passwords in storage or token-bearing diagnostic output.

**Failure response:** SDK mismatch, decoder/segment failure, wrong resume offset or auth leakage blocks the claimed path. Revisit the adapter, media profile/transport or supported matrix. Do not fix by proxying streams or storing offline history.

## P02 - Building laboratory

**Assumption and affected decisions:** T05-T07, T09-T10, T16, T18. One inspectable generator produces meaningful within-family variation, valid fits and legible artwork, independently of town or live Jellyfin. Covers M03, M04, M09 and visual evidence for M11.

**Smallest useful scope/environment:** internal Workshop build, pure generator test runner, pinned desktop browser/render environment and synthetic licensed artwork. At least **100 predeclared fixture/seed combinations** across every representative MVP cinema family, multiple plot widths, dark/bright art, missing metadata/hash/poster, duplicate-looking titles, long and non-ASCII titles. Include more than one member of each family on comparable plots. Do not count hand-picked showcase renders as the batch.

**Expected result and measurable gates:**

1. Generate all descriptions without DOM or GPU. Repeat in reverse/shuffled order and compare canonical fields; zero differences for equal inputs/rules. Change progress/favourite only; zero geometry changes. Workshop and production composition modules give the same descriptors for the same cases.
2. Across the batch: zero unhandled exceptions, non-finite values, invalid indices, unsupported attachments, unintended blocked entrances or envelope overruns. Check intended intersections separately from prohibited ones. Missing data yields the declared fallback, not an empty scene. Record fallback reasons and treat unexpected structural fallbacks on nominal cases as failures.
3. Produce fixed-camera contact sheets and street-level views. With posters hidden, a human identifies at least three meaningfully different massing/roof compositions per implemented family across its varied nominal fixtures (a screening criterion, not a mandate for a family count). With artwork shown, inspect full-size primary examples for every family, all flagged outliers and all missing/long-title cases: visible entrance, correct poster aspect, readable title or reachable full title, harmonised palette. Record pass/rework by fixture using the [building rubric](design/BUILDING_DESIGN.md). A high shape count alone is not acceptance.
4. Use one reusable preview renderer; repeat the gallery and inspect resource counts for unreleased per-preview allocations. Check warm/dark and generic swatches; if BlurHash coverage/quality is inadequate, propose a deterministic bounded alternative rather than claiming palette success.

**Failure response:** isolate failed fixture and part IDs, revise composer/compatibility/plot rules or colour policy, then rerun the **entire** fixed batch. No saved per-title overrides.

## P03 - Street laboratory

**Assumption and affected decisions:** T06-T09, T11-T12. Connected templates can organise the catalogue, respect terrain/clearance and minimise unrelated relocation without history. Covers M02, M05, M09.

**Smallest useful scope/environment:** CPU-only plan/graph checks plus Workshop eye-level street view on a desktop browser. Use an empty library, singleton, a short mixed street, and a multi-block fixture (e.g. 250 items) with collections, shared genres, missing fields, overflow capacity, negative coordinates and a region boundary. Fix template versions, footprint classes, configured slope limit and walker clearance before each run.

**Expected result and measurable gates:**

1. For each non-empty completed fixture, one plot per represented authorised ID, zero duplicates/forbidden IDs and zero overlapping reserved footprints or blocked routes. From the arrival point a graph traversal plus swept-footprint check reaches **every** represented entrance. All grades/widths satisfy the configured walking envelope. Verify crossings and connectors in both directions, not just centre-point connectivity. Empty input produces no fabricated media.
2. Run the same inputs in at least five page/order permutations. Canonical graph, parcel ownership, entrances and descriptors must agree exactly. Check queries just below/at/above signed region edges: no missed extent or duplicate owner. Map/debug anchors and rendered entrances agree within one plan unit after conversion.
3. Add/remove one title in a group with reserved capacity. For this control fixture expect zero relocations outside that group. Separately test a full block, a new group and metadata changes; report changed plot count, fraction and distance of moves, not an absolute guarantee. Review local cohesion, eye-level orientation and access to every movie through the directory during planning.

**Failure response:** disconnected approaches, order dependence or global churn in the capacity control fixture means revise connectors, canonical allocation or fit rules. Do not persist old placements.

## P04 - World benchmark

**Assumption and affected decisions:** T01, T05-T06, T08-T11, T18. Rendering and decode cost can be bounded by the active area while complete catalogue access grows to 20,000. PRD §19 and long-term acceptance D; use smaller runs for the MVP.

**Smallest useful scope/environment:** one named ordinary laptop with integrated graphics (e.g. Intel UHD-class or equivalent), recorded RAM/driver, real hardware acceleration, fixed power mode and browser. Establish a reference 1280 x 720 viewport at DPR 1. Repeat on another supported device before broadening claims. Use representative synthetic catalogues of 100, 1,000, 5,000 and 20,000 movies with realistic metadata sizes, distinctive families, artwork, visible titles and collision. Build the same fixed route, rapid turn, distant destination and return, at the same active density. Record at least three repeated measured runs after warm-up and separate cold-load runs.

**Expected result and measurable gates:**

- Every accessible ID resolves through the index/directory; sample destinations across the full plan, including the farthest occupied region. Check visible detail at normal eye level. No per-title detailed mesh, decoded poster or mounted DOM row for the entire library. The lightweight index may grow with item count.
- Declare per-profile caps on active regions, concurrent decodes and estimated retained resources before the run. Record high-water marks and backlog; no cap exceeded except an explicitly budgeted transition allowance. On repeated return to an identical warmed active set after queues settle, resource counts return to the recorded baseline or a documented bounded pool; zero continuing growth in owned handles over at least five cycles. Record process/heap estimates alongside renderer counts where available. No exact VRAM claim from JS counters.
- Report median and p95 frame times together with stalls and draw/triangle counts. Initial reference gate for Eco: median at most 34 ms and p95 at most 50 ms during the representative active route. For a claimed Balanced ~60 FPS profile, test median at most 17 ms and p95 at most 25 ms on the named device/settings, or explicitly mark that profile unsupported/blocked. These diagnostic tolerances operationalise, not replace, PRD §19.8.
- Time first usable browse and first walkable street separately; target first meaningful interaction within ~30 seconds under stated favourable conditions. Measure cached panel opening against <200 ms; measure search <300 ms, prepared fast travel ~2 seconds and home arrival ~5 seconds only when those features exist. During fullscreen test that optional world frames/uploads cease after the transition; playback must remain usable. Measure actual playback startup separately from local scene timing.

**Failure response:** distinguish CPU generation, main-thread tasks, draw calls, texture transfers, server and decoder costs. Reduce optional detail or change scheduling before reducing media access. Revisit worker offload or data layout only with a trace. Do not claim 20,000 support from empty placeholders, one desktop GPU or a fixture count alone.

## P05 - Media interaction

**Assumption and affected decisions:** T04-T05, T09, T11-T14, T18. A user can deliberately interact and watch a real movie without focus traps, accidental panels or renderer-dependent playback. Primary interaction evidence for M05-M08; contributes recovery evidence to M10 and integrated UI/street review to M11 alongside P02.

**Smallest useful scope/environment:** one small street, two adjacent entrances, an occluding corner, real test movie/server from P01, desktop keyboard/mouse, a browser that permits pointer lock, and a run with capture/graphics unavailable. Include a keyboard-only user and screen-reader spot check. Record dwell/range, camera speed and current input mode.

**Expected result and measurable gates:**

1. Walk past entrances 20 times without explicit activation: zero full panels and zero autoplay. Hold deliberate in-range gaze on each unobstructed target; preview the correct ID. Look away/leave range and clear it. No selection through the occluder. Explicit action opens details, releases movement/capture and gives visible focus. Back restores a predictable target without silently locking the pointer.
2. Walk into corners and along narrow pavements at normal and throttled frame rates; zero tested wall crossings or inaccessible expected entrances. Alt-tab/unlock with movement held and return: no leap or stuck key. Repeat with drag-to-look, reduced motion and capture denied.
3. Start/resume a real movie, enter fullscreen, pause/seek and return. No duplicate player/session on presentation change, no unexpected restart, continued progress reporting and no ongoing unnecessary world loop in fullscreen. Lose the WebGL context while playing: media time still advances and controls remain usable. Exercise playback failure and a recoverable return to directory/exploration.
4. From a clean start with 3D disabled, browse, open details and play using only the keyboard. Zero Three.js chunk requests, no canvas dependency, readable/announced names and useful focus order. Force separate renderer creation failure after opting into exploration and repeat the media task. A network trace for the opt-in failure is expected to differ from the no-3D run.
5. Capture the eye-level street, intentional preview and open details at normal and reduced settings. Review the integrated lighting, title/poster readability, panel contrast and pixel-inspired styling against the [experience design](DESIGN.md) and [UI design](design/UI_DESIGN.md). Record a human pass/rework verdict for the combined interface; P02's isolated building images cannot establish it.

**Failure response:** fix controller ownership, capture/focus transitions, collision or player presentation. A passing scripted click path cannot override a failed keyboard or real-playback check.

## P06 - Drop-in deployment and administration

**Assumption and affected decisions:** T01-T03, T13, T17-T19. The existing server can serve a reversible release web tree at root and under a proxy prefix, with a working official administration client and no additional production runtime. Primary evidence for A01, the installed build's A05 network/resource constraint and distribution gate E. Contributes to A02, A06 and A07 under real deployment; does not replace the operation and permission tests in P01/P05.

**Smallest useful scope/environment:** a disposable unmodified Jellyfin installation with its *matching* stock web distribution, admin and limited test accounts, a repeatable backup/restore of web files and synthetic server data. Test default `/web/` and a non-root URL such as `/family/web/` through a representative existing reverse proxy. Use clean and previously stock-client-used browser profiles. Record exact package/image paths, versions, original web-tree checksums and relevant semantic server data before the test. Do not replace a real user's installation.

**Expected result and measurable gates:**

1. Assemble only built client release assets plus the separately retained authorised official web tree. First try the intact official tree at a distinct subdirectory. No Workshop/demo fixtures, extra process, database, plugin, required external resource or server code change. Confirm required notices and a compatible source/distribution plan before redistribution.
2. At both paths load the entry, CSS, initial and lazy JS, fonts/textures, meaningful API JSON and playable media. Validate response type/content and scope, refresh/back/hash navigation and login/restore/logout. Zero authenticated requests to an unintended origin or the wrong installation prefix. Verify external internet can be blocked with local Jellyfin reachable. No extra rewrite supplied by a dev server.
3. As admin, open the shortcut and reach a real **official dashboard** showing the expected test server/library information, including a lazy subpage and refresh. Reauthentication inside the official client is acceptable. No token in the navigation URL; no dependence on scraping its storage. For a limited account with no active official admin login, there is no shortcut and opening the official URL directly does not grant privileged operations. Also switch from an admin to a limited Jelly Town account in the same browser after authenticating independently in the dashboard: check for stale Jelly Town data and identify whether a separate official logout is needed. Do not claim that one client's logout revokes a different session. Record effects of existing official-client service-worker registrations and same-origin storage separately from Jelly Town. A blank shell, login loop or ordinary movie page is not admin access.
4. Restore the stock web tree, verify file checksums or package integrity and load the official client again. Accounts, permissions, configuration and library membership remain intact; only deliberate standard auth/playback changes are allowed. Rehearse a package/image update in the disposable environment, document when web files must be reassembled and repeat the checks before claiming upgrade support.

**Failure response:** if nesting breaks official routing, try the separately authorised fallback candidate with retained stock asset paths and an alternate stock entry. If no layout passes, mark admin packaging **blocked** and do not publish a production replacement recommendation. Never solve this with an extra service, new backend route, token handoff or reimplemented dashboard.

## Risks outside v0.1

SyncPlay needs multiple permitted accounts, real clock/command handling and two actual players; test permission denial, group lifecycle, drift, disconnection and individual recovery before v0.5 claims. Validate background audio, immersive video, book formats/progress, home timing, transport and mobile/TV controls at their milestones. Audit version and licence changes before each distribution. The [architecture](ARCHITECTURE.md) is ready for authorised investigations, not a declaration that any of these gates has passed.
