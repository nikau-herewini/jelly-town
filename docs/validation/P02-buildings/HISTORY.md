# What failed before the final batch

The input slate stayed fixed. These are development runs, not additional films. The early family revisions were uncommitted; their original per-fixture diagnostic stream was not preserved. The first summary grouped by part and stripped IDs, and truncated one bearing diagnostic. The totals and part names below are retained observations, **not** a reconstructed fixture-level transcript. The final oracle writes full identities and part diagnostics to `node.json` on failure.

## 1. A visually plausible joint can still be wrong — FAIL

The first solid-profile inspection found **452 prohibited intersections and 27 insufficient top bearings across 80 of 100 fixtures**. An earlier AABB-only probe also treated empty Gothic gable corners as solid. Those false positives are not part of the 452. The independent oracle tests the occupied profile; it does not exempt named Gothic parts.

| Family | Intersections | Where the initial rule went wrong | Family-level correction |
|---|---:|---|---|
| Art Deco | 120 | `vestibule-glass` right jamb/head/sill against `fluted-jamb-1`; `poster-frame` left jamb/head/sill against `fluted-jamb--1`. | Move the window and poster inward. |
| Futuristic | 0 | No solid intersections or bearing failures in this run. | None for this fault. |
| Gothic | 170 | `aisle-light-248-sill` and the poster casing crossed the nave piers; quoins crossed the sign band. In the chapter hall recipe, `vestry-roof` entered the nave. | Move the piers and quoins clear and narrow the vestry roof to its host. |
| Storybook cottage | 80 | Front casement shutters and the poster frame crossed the principal timbers; the affected side depends on the recipe. | Move casement and poster inward. |
| Industrial | 82 | The ticket-office jamb/head/sill and apron or poster casing crossed a steel column. In the barrel works, the dispatch shed crossed the left/sill of the corner glazing. | Re-space the office, apron, casing and glazing. |

The **27 additional bearings** were three clerestories on nine Industrial sawtooth cases. `bay--228-clerestory`, `bay-0-clerestory` and `bay-228-clerestory` ran from -1281 to -233 cm in Z; `production-hall` supported -1264 to -250 cm. That is an unsupported **17 cm at each end** of a wall, not a legal roof eave. The fix shortened the clerestories, not the inspected frontage or clearance. No per-ID repair or oracle tolerance was introduced.

## 2. Valid fits hid repetition — PARTIAL

The first corrected forms gave 100 valid buildings, 8,874 supported joints and zero unexpected fallbacks. Their aggregate descriptor-map hash was `e0aa80785620d6b9f359a475010217ab86b8c19faaf4f96ccd9b9c2386def6b9`. Despite three recipe names per family, only **16 distinct mass-and-roof geometries** existed across all five families. The same-width controls largely repeated. The structural checks alone did not detect the repetition.

The same 15 recipes now have independently named choices for the size of a plot-fitting wing, roof profile, upper-storey height and window/clerestory rhythm. Frontage bounds and the height budget limit the choices. The rule changes do not depend on fixture ordinal, a generated screenshot, or whether someone liked a previous result. The final batch has **98** distinct mass/roof geometries; the two repeats are explicitly identified as S1 and S2 in the sheets. There is no 100-unique-silhouettes acceptance gate.

## 3. A dark input is not necessarily a dark swatch — FAIL on the controls

The initial integer luminosity cutoff `< 85` placed two of the five original dark prints (weighted luminosities 85 and 87) in the cool bucket. That gave 12 night and 28 lagoon results rather than 20 of each. `print-ink-2` uses `< 96` for all families. The browser checks the expected warm/cool/dark/bright swatch against every valid fixture, not the classifier against its own implementation. No poster was recoloured or exchanged. Real-world artistic quality is still open.

## 4. A CSS pixel is not necessarily the captured drawing-buffer pixel — FAIL

At `b82a14eca0f785d684eabfe14abb85c14b57e8c6` the built canvas was 900 x 640, but the Playwright element JPEG was **900 x 641**. Its CSS box started at a fractional page coordinate. The run stopped at the default view rather than fitting the unexpected JPEG into a contact sheet. At `93c7cd15e9824a2032bb5a9366ed2f906c75a04f` the runner captured the actual preserved WebGL drawing buffer at JPEG quality 0.84. It still checks the DOM and backing sizes, decodes the JPEG, tests content, and rejects a blank, wrong or stale image. The complete two-cycle run then passed with **zero per-view retries**. The normal Workshop UI was also exercised independently of the capture API.

These corrections changed the common rules or the evidence harness; none changed the 100 declared identities. Earlier previews and headless-only checks are not used as final visual or hardware evidence.
