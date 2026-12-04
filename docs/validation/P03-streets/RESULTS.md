# P03 results: a connected street, not permanent addresses

**Technical gates: PASS on the fixed synthetic catalogues. Review checkpoint: accepted overall. Detailed human evidence: PARTIAL.** The planner reached every exterior cinema stop, including all 250 in the large case. Six input/page variants reproduced the plans and buildings without consulting previous placements. Spare capacity prevented unrelated moves in the control. A full block did not: adding one film displaced eight neighbours.

[Open the field notebook](survey/index.html) · [Visual plates and review questions](REVIEW.md) · [Protocol](EXPERIMENT.md) · [Run receipt](run.json) · [Failure history](HISTORY.md) · [Reproduce](REPRODUCE.md)

## What was measured

Measured source `18f2dae39211fab3b6b3196b245f02fbf278dfe2`, after the predeclared protocol at `aaf3abe56fec1f766323689f056a4a94ec889fca`. Original local fixtures only. There is no Jellyfin session in this experiment. Node built each full street; Chromium rendered local P02 cinemas at fixed camera stations. The Workshop never loads the archived plans below. They are evidence, not a source of world state.

| Authorised snapshot | IDs / plots / stops reached | Blocks | Graph nodes / edges | Safe directed traversals | Indexed queries vs exhaustive | Multi-cell plots |
|---|---:|---:|---:|---:|---:|---:|
| [Empty](plans/empty.json) | 0 / 0 / 0 | 0 | 0 / 0 | 0 | 19 / 19 | 0 |
| [Single, missing metadata](plans/single.json) | 1 / 1 / 1 | 1 | 8 / 7 | 14 | 31 / 31 | 1 |
| [Short, mixed](plans/short.json) | 12 / 12 / 12 | 2 | 38 / 38 | 76 | 76 / 76 | 6 |
| [Blocks](plans/blocks.json) | 250 / 250 / 250 | 32 | 754 / 784 | 1,568 | 988 / 988 | 86 |
| [Restricted](plans/restricted.json) | 215 / 215 / 215 | 28 | 652 / 678 | 1,356 | 853 / 853 | 80 |

### P03.1: physical reachability and authorisation — PASS

- Exact full server/item key membership, no duplicate or forbidden plots, no overlapping reservations, no P02 part outside its plot, no blocked approach. Group occupation in the large case: 46 Crime, 47 Science Fiction, 48 Horror, 49 Romance, 49 Action and 11 Mixed. The 12 compatible non-null collection runs were contiguous within their neighbourhoods. Conflicting rows for the same key were rejected, not resolved by page order.
- The independent CPU oracle recomposed buildings from the original authorised rows. It transformed all 976 mass and 23,891 other part bounds in the large plan. It checked the physical door, the clear apron to the door, the exterior stop **65 cm outward** and the foundation/plot transform. Reaching a graph node inside a building would not pass.
- Each straight route swept a conservative **60 x 60 cm** footprint containing the declared 30 cm radius, with 180 cm of headroom. Polygon subtraction checked the entire swept area for support, not just points on the centreline. The checks compared elevations where faces touch and swept the body against 3D part bounds. Road without a marked crossing could not supply walking surface. A graph traversed only edges that were physically safe in both directions.
- The 1,568 directions comprise 756 pavement, 248 connector, 64 crossing and 500 approach traversals. The narrowest declared approach was 136 cm. Peak travel grade was **2.568%**; maximum face grade was **2.571%**, both below 5%. All 94 road faces matched the pavements on both longitudinal edges (188 seams); 93 intermediate cross-sections joined, with two open street ends. The oracle also caught a deliberately floating connector road that did not affect pedestrian reachability.
- [Counterexamples](../../../tests/unit/p03-oracle.test.ts) include an intact pavement with a missing graph edge, a 50 cm marking claiming 120 cm width, a 1 cm gap, a raised lip away from the centreline, an unsafe ramp, actual wall/sill collisions, an inverted facade and a wrong owner. These are intentional negative controls, not failures in the measured catalogues.

### P03.2: repeatability, signed regions and presentation — PASS

- [Node](node.json): six page/order controls per fixture, including reverse, key-shuffle and overlapping pages. The 250-row overlapping case submitted 281 rows. Complete canonical plans and inventories of `(full key, SHA-256 of full P02 descriptor)` matched in all cases. Empty and singleton order comparisons are necessarily trivial. Draining the cooperative planner gave the same plan as the synchronous API.
- [Browser](browser.json): five plan hashes and five full descriptor inventories matched Node. Reload restored the initial short directory, plan, descriptor inventory and default image. The comparison hook composes one explicitly requested authorised building; the diagnostic census is separate from the render smoke. It is not a reason to instantiate 250 meshes.
- Region owners are floor-divided plot origins. Half-open extent membership is separate: 250 plots had 336 memberships, including 86 straddlers. All **1,967** primary-fixture queries matched brute-force overlap, with no duplicates. The probe set included one-centimetre strips on both sides of signed boundaries and zero. A [separate occupied negative-seam control](../../../tests/unit/p03-plan.test.ts) exercised both axes at -4096/-8192 cm and an exact upper edge.
- The audit read SVG door marker positions and the bottom centres of mounted threshold panels through their actual mesh world matrices. Map error: **0 cm**; maximum mounted error: **0.50 cm** in 169 measurements (both facings and block 32), below the 1 cm gate. The 0.50 cm is an intentional render offset from the facade. This is a transform test, not pixel occlusion testing of every door. Survey eyes were 165 cm above actual walk nodes.
- A [clean checkout replay](replay.json) reproduced all five plan files, the entire Node record, all five JPEGs and all ten captured SVGs byte-for-byte. Both station resource-count cycles matched; elapsed times are not an equality criterion.

### P03.3: changes, directory and street review — PARTIAL

**Relocation measurements: PASS.** A move changes a shared film's physical slot, transform or facing. Distance below is horizontal between plot origins, rounded to the nearest cm. Added and removed films are not counted as moved. [Node evidence](node.json) includes every moved key, both slots and their coordinates. "Inside" includes a shared film whose old or new group was affected by the edit.

| Edit | Moved / shared | Inside / outside affected groups | Maximum | Mean among moved / all shared |
|---|---:|---:|---:|---:|
| 5 Crime + 4 Romance, add sixth Crime | 0 / 9 (0%) | 0 / 0 | 0 m | 0 / 0 m |
| Remove that Crime film | 0 / 9 (0%) | 0 / 0 | 0 m | 0 / 0 m |
| 8 Crime + 8 Romance, add ninth Crime | 8 / 16 (50%) | 0 / 8 | 33.22 m | 22.71 / 11.35 m |
| Add the previously absent Action group | 0 / 16 (0%) | 0 / 0 | 0 m | 0 / 0 m |
| Move one film from Crime to Romance | 10 / 16 (62.5%) | 10 / 0 | 129.21 m | 31.45 / 19.66 m |
| Display titles and status only | 0 / 16 (0%) | 0 / 0 | 0 m | 0 / 0 m |

Opposing-pair padding absorbed the small add/remove. Overflow consumed a pair before Romance; all eight Romance films (`film-021` through `film-028`) moved. Action sorts after both groups in this fixture. Its zero is **not** a general guarantee for inserting a neighbourhood. All 12 before/after snapshots passed the physical oracle.

**Supplemental permission-change observation:** removing the 35 multiples of seven changed membership in all six neighbourhoods. **209 of the 215 surviving films moved (97.2%)**, up to **415.61 m**; mean 195.43 m among movers. This was neither an access violation nor a failure of the spare-pair control. It shows why identical-input determinism cannot be advertised as stable addresses across catalogue revisions.

**Directory and stale work: PASS.** With real construction held after its first slice, the 12-row directory was keyboard-usable, with no plan, mounted door or art request. The second selection, `film-002` / Quiet Orbit, became the active frontage when that revision completed. The 250-film run yielded 39 times. Changing to the restricted view invalidated the earlier job. No forbidden ID appeared in the directory, selection, published plan, map, mounted geometry or active art ledger. The restricted scene also remained unchanged when held **actual image decodes** for an older frontage succeeded or were made to reject. The pre-fix exception is retained as [B3-1](history/late-decode.json). Native no-WebGL fallback kept the map and keyboard directory usable.

**Human review: accepted overall.** The [notebook](survey/index.html) has five eye-level frames, matching maps, a full-plan explorer and the edit table. Agent inspection is recorded in [REVIEW](REVIEW.md). The P03 reviewer replied "LGTM". No station-specific or separate cohesion and orientation judgments were recorded.

## Boundaries, reuse and remaining risks

Decision 00 is unchanged. The browser verified 46 static responses against file bytes on a temporary loopback listener: zero external requests, sockets, failed static requests or app storage calls. One WebGL 2 context per enabled document; no context for the disabled control. Two local station cycles on **SwiftShader** only. No live permissions, free movement, device FPS, VRAM, 20,000-film scale, playback or release installation tested here.

Keep the pure planner, shared cheap frontage projection, signed index, physical counterexamples and revision guard as reuse candidates. Do **not** promote the full SVG directory/map, synchronous snapshot sort, per-part meshes, or local poster decode policy as a release streaming design. The graph guarantees designated routes, not arbitrary free-space walking. Before promising location stability, test a less compact expansion policy against these same churn controls, without saving placements. Keep the directory available during a rebuild.

**M02: PARTIAL** (synthetic coverage and routes; overall visual approval, not first-person navigation evidence). **M05: PARTIAL** (space and clearance, not a movement controller). **M09: PASS for these fixed rules, inputs and runtimes**. [Regressions](regressions.json): strict types, 161 unit and 24 non-live client browser tests passed; P02 retained all 100 descriptor hashes, 201 JPEGs, ten sheets and both resource cycles. The P06 seven-file payload still has its accepted digest. **P05 and P04 remain NOT TESTED.**
