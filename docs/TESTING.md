# Testing and evidence strategy

T18 defines two tracks: automated regression checks and release evidence on named installations/devices. This is a design, **not a list of passing tests**. [Product acceptance criteria](ACCEPTANCE_CRITERIA.md) identify required behaviour; [P01-P06](VALIDATION_PLAN.md) specify the experiments. For the implemented media entry, see the [current commands and evidence boundaries](foundation/B-media/REPRODUCE.md) and [foundation results](FOUNDATION_REPORT.md).

## Test layers

| Layer | Tools/environment | What it proves and does not prove |
| --- | --- | --- |
| Types and build | Strict `tsc --noEmit`; separately build static client and Workshop | Contract compatibility and compilable entries. Does not prove runtime behaviour or correct prefix resolution. |
| Pure model | Vitest without DOM, Jellyfin, Three.js or GPU | Determinism, placement and component validity on specified cases. Does not establish aesthetics. |
| Adapter/controller | Vitest with synthetic typed inputs, fake clock, controlled promises and HTTP fixtures | Normalisation, cancellation, auth/error handling, play reporting and lifetimes. Cannot certify a server version or decoder. |
| Browser integration | Playwright against the **built entries**, clean browser contexts and request/storage observation | Focus, interaction, startup dependencies, release content, recovery paths and session separation. A mocked browser flow is not real-server evidence. |
| Visual review | Isolated Workshop cases, pinned browser/OS/fonts/renderer, selected reference captures and contact sheets | Regressions in *that environment* and human evaluation of variation, legibility and coherence. Does not establish cross-GPU pixel identity. |
| Compatibility/performance | Disposable unmodified server with authorised synthetic accounts/media; real integrated graphics; named browsers and assistive technology | Evidence for exactly the combinations exercised. Headless software rendering and desktop emulation do not qualify as real mobile/TV/GPU validation. |

Every committed test must run through an automated command or CI job. A hardware procedure without automation is a documented validation procedure, not a dormant test file. Always report skipped, unavailable and blocked checks. Do not add a permanent production service for testing. No real credentials or private libraries in fixtures, prompts, screenshots or logs.

## Deterministic and geometric tests

- Freeze schema and rule versions. Use known UTF-8/hash/choice vectors, missing vs empty fields, non-ASCII labels, primary vs secondary genre, duplicate-looking labels and full-ID ties. Include negative plan coordinates and exact region boundaries. Verify the same canonical output after permutations, batching, reload and different generation scheduling.
- Check geometry invariants separately from raster output. Assert finite values, valid indices, meaningful extents, compatible sockets, footprint/clearance, allowed intersections and poster aspect. Test narrow plots, long titles, missing artwork, collection grouping and mixed metadata. Progress, favourites and graphic presets must not alter fundamental geometry. An intentional palette-rule change need not change geometry.
- Test connected pedestrian graphs from arrival to every represented entrance, traversable corridors and slopes, no overlap of reserved envelopes, no unreachable disconnected cells. Log relocation after catalogue edits; do not test a false invariant that nothing can ever move.
- Test renderer boundaries: integer-to-metre transforms, owner vs neighbour lookup, late-job discard, eviction with shared resources, last-owner disposal and action IDs across LOD changes. Test a failed/lost context separately from a failed player.

## Browser and real-server integration

Exercise both paths: login → directory → details → play/resume without importing Three.js, and login → walk → intentional preview → explicit details → play → fullscreen → back. Include empty/slow/denied library, malformed metadata, expired credentials, missing art, unsupported playback and refused pointer lock. Verify the intended accessible name/role, focus return, Back behaviour and motion defaults. Use manual keyboard and screen-reader review along with automated checks; WCAG 2.2 AA is a target for applicable UI, not an automated certification.

Use fixtures to control timing: hold Alice's page/artwork request, switch to Bob, then resolve Alice's request. Assert no old record, texture, panel, list row or resume request is published. Repeat while playback and region jobs are pending. Test late responses after logout, 401 vs item-specific 403, server unreachable during restore/logout, and opted-in vs default login. Compare with a real restricted account before claiming permission safety.

On a real server, verify actual playback time/frames and the media method, not a successfully loaded manifest. Check seek, pause, stop and resume position in a separate official client. Test one source that needs the supported server transcode path. Browser format hints and the Jellyfin SDK method list are not support evidence. Authenticated URLs must be redacted in traces; inspect the destination and parameter *names*, not retained token values.

## Architecture and privacy gates

1. Check module imports, including transitive eager entries, and reject production dependencies on Workshop/fixtures or generator dependencies on SDK/React/Three/DOM. Guard uses of prohibited storage and isolate the single auth exception. Permit known dynamic imports at explicit boundaries; lint alone cannot establish what ships.
2. Inspect actual build output and dependency/chunk graph for dev fixtures, unintended public files, external resource URLs and licence notices. Verify a non-3D network trace loads zero renderer chunks; do not rely on chunk filenames alone. Block external origins with Jellyfin reachable and exercise normal startup, browsing, art and player paths.
3. Observe storage **from before application initialisation** and after actions, logout and reload: local/session storage, cookies, IndexedDB, Cache Storage, service workers, OPFS and equivalent stores. Check both access attempts and residual data where supported. Verify only the necessary explicit login record is retained when requested, and that logout clears it. Normal browser HTTP caching is permitted. Separately scope observations of the retained official client; its storage is not a Jelly Town auth interface. Do not clear someone's whole origin to manufacture a passing result.
4. Check outgoing requests and resulting Jellyfin state. Only intended user/standard media actions may write. Confirm no preferences, hidden playlists, metadata edits or fake progress for town state. Verify release files with MIME/content expectations under a real prefix and inspect actual official dashboard access. Mock servers and the Vite development server do not test drop-in packaging.

## Visual regression and benchmarking discipline

Use synthetic, licensed fixtures with pinned rule versions. Fix camera pose/projection, viewport, DPR, fonts, lighting, simulation time, seed and level of detail. Wait for explicit preview readiness (including poster or declared placeholder), not an arbitrary sleep. Freeze JS/WebGL time as well as CSS animation. Keep the exact descriptor beside the capture. Review both isolated forms and street-level compositions; hide posters for a silhouette pass. Different GPU drivers can produce different antialiasing. Limit pixel comparisons to the pinned environment and use reviewed tolerances. A baseline update must identify the intended visual change, not accept the entire diff set blindly.

Benchmark the built application, not the dev server. Record device, GPU, driver, RAM, OS/browser/version, viewport, DPR, power/thermal state, quality, catalogue, route, network/server/transcode configuration and warm/cold conditions. Measure time to direct browsing separately from first street, panel latency, actual playback startup and frame time percentiles. Compare active-region counts, draw calls, triangles, estimated decoded texture bytes and counts after repeated eviction. Process/heap tooling is supplemental; mark unavailable memory measurements unknown. Do not infer VRAM from transferred bytes. Evaluate later fast travel, home arrival, search and Eco/Balanced targets only when those features exist. The [validation plan](VALIDATION_PLAN.md) defines the initial numeric gates.

## Release evidence

Map each criterion to its applicable evidence; no single experiment passes the whole release:

| Criteria | Evidence owners |
| --- | --- |
| A01, A05 | P06 built release on the unmodified backend; build inspection and offline-external-network browser checks. |
| A02-A04, A06-A07 | Storage, network and server-effect audits across P01/P05/P06; include reload, normal media writes, restricted accounts and late requests. Test only supported operations in this milestone. |
| M01, M07, M10 | P01 real authentication/consumption; P05 fullscreen, return and errors; include empty-library and expired-login cases. |
| M02-M05, M09 | P02 identity/visual/geometry batch; P03 layout, entrances and repeatability; P01 artwork plus P05 real approach/movement. |
| M06, M08, M11 | P05 explicit interaction, keyboard-only non-3D flow and combined UI/street review; P02 supplies the individual-building evidence for M11. |
| M12 | All applicable A gates with linked results, not only the happy-path demo. |

P04 provides scale/resource evidence alongside, not in place of, those gates. Record build/commit, versions, data size, steps, expected/observed, evidence and disposition: pass, fail, blocked or not applicable to this milestone. Long-term scalability and future SyncPlay/book/TV capabilities cannot be marked passed by the v0.1 suite.

References: [Vitest](https://vitest.dev/), [Playwright screenshot comparisons](https://playwright.dev/docs/test-snapshots), [Playwright accessibility testing](https://playwright.dev/docs/accessibility-testing), [WCAG 2.2](https://www.w3.org/TR/WCAG22/).
