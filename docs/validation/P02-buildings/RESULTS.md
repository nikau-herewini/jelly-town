# P02 result: sound geometry and an accepted visual checkpoint

**Accepted for progression; detailed visual evidence PARTIAL.** All 100 predeclared films produced supported buildings, with identical descriptors from Node, the movie projection, and the built Workshop before and after reload. There are **15 architectural recipes and 98 distinct mass-and-roof geometries**, not 100 unique designs. Two pairs have exactly the same poster-hidden image. All remain in the gallery. No street has been generated and no real server was accessed.

**Review:** [gallery and rubric](REVIEW.md) · [ten contact sheets](gallery/sheets/) · [full-size shapes](gallery/silhouette/) · [full-size street views](gallery/street/) · [five neighbours](gallery/lineup.jpg). The [offline atlas](gallery/index.html) uses these captures, not another renderer. [Protocol](EXPERIMENT.md) · [reproduce](REPRODUCE.md) · [measurement index](run.json) · [retained failures](HISTORY.md).

## What was measured

| Predeclared gate | Result | Expected vs observed |
|---|---|---|
| 1. Equivalent descriptions | **PASS** on the named runtimes | 100/100 identities preserved. Zero descriptor differences with reversed or shuffled input, modified progress/favourite/watched state, or the production-shaped movie projection. 100/100 browser hashes matched Node before reload; 100/100 matched again after reload. Both runtimes are V8; not a second-engine result. |
| 2. Geometry and compatibility | **PASS** for the final batch | 0 exceptions, prohibited intersections, bearing errors, blocked entrances, overflows or unexpected fallbacks. 9,837 parts, 58–167 per building, with 9,569 supported non-ground joints. 9 actual indexed primitives, 300 triangles total in the catalogue, passed the mesh audit. This is a structural screen, not a play-through or an engineering simulation. |
| 3a. Review material and mechanical identity checks | **PASS** | 100 neutral massing images, 100 eye-level colour images, 10 labelled contact sheets and 1 fixed lineup. Each whole poster or placeholder fit inside its measured frame at the source aspect. Full title accessible in the Workshop outside the texture, including long and Unicode cases. |
| 3b. Meaningful variation, cinema identity and shared style | **PARTIAL** | The reviewer accepted P02 after delivery of the gallery. The response did not name three nominal plates per family or give individual street verdicts. No such observations are attributed to the reviewer. |
| 4. Reuse, palette and isolation | **PASS** for the named software-rendered run | One WebGL 2 context per document; 0 lost. 2 complete 201-view cycles with identical peak and warmed-idle counts. All current-tag warm/cool/dark/bright and family-fallback controls selected their expected swatch. Zero unexpected HTTP requests, sockets, storage calls or residue. |

[Node measurements](node.json) include every identity, recipe, plot width, diagnostic, part count, contact count and SHA-256. [Browser measurements](browser.json) include the independently obtained digests, actual mesh sizes, frames, swatches, resource counts and image digests. [Isolation rehearsal](isolation.json): change one marquee finish in a disposable copy of the Art Deco module. Exactly the intended role changed in its 20 descriptors, the other 80 were byte-equivalent, and all remained structurally valid.

## How much variation is there?

| Family | Cases | Nominal | Nominal recipes | Distinct mass/roof shapes | Distinct shapes on the 10 nominal 14.4 m plots |
|---|---:|---:|---:|---:|---:|
| Art Deco | 20 | 16 | 3 | 19 | 10 |
| Futuristic | 20 | 16 | 3 | 19 | 9 |
| Gothic | 20 | 16 | 3 | 20 | 10 |
| Storybook cottage | 20 | 16 | 3 | 20 | 10 |
| Industrial | 20 | 16 | 3 | 20 | 10 |

The geometry key uses sorted `(shape, position, dimensions)` tuples for masses and roofs, with no IDs, poster, title, palette, details or recipe label. All three recipes in each family occur even on the nominal 14.4 m plots. Shape hashes detect differences in centimetres; they do **not** measure their importance to a viewer. The count of distinct neutral images happened to agree. `art-deco-10/19` (S1) and `futuristic-02/12` (S2) have identical shape geometry **and identical silhouette JPEGs**. Other small variations may also read alike. There were no repeated street captures by the sampled-image detector.

**Agent inspection, not the acceptance verdict.** The five neutral sheets show step towers versus paired pylons, ramps versus domes, single versus twin spires, raised lofts versus low hipped roofs, and sawteeth versus barrel roofs. In the full-size primary views, the shared door scale, framed art and dark nameboard tie the families together. Those same repeated frontage elements can overwhelm the architecture. `gothic-02` may read first as a church, `industrial-11` as a depot, and `storybook-cottage-05` as a house. They are review prompts, not hidden failures or per-title repair candidates. On `storybook-cottage-15` the sign deliberately ends in an ellipsis; on `futuristic-20` the frame says `NO POSTER` and the title is `Untitled film`. Text on the small contact sheets is not a sign-legibility test. Use the full-size plates.

## Identity, colour and fit

- 20 original, reproducible PNG illustrations, not internet posters or five recolours of one facade. The fixture maker checks their encoded bytes, dimensions, content tags and DC colours derived from actual pixels. 95 mounted posters: 25 at 128 x 192, 25 at 144 x 192, 25 at 144 x 144 and 20 at 192 x 108. The 5 absent posters used a 300 x 420 labelled placeholder. The fitter measures the real panel meshes, not just the target formula.
- `print-ink-2`: 20 each amber, lagoon, night and paper, plus 20 family defaults. Each family has one missing hash, stale tag, malformed hash and absent poster. All 15 present-but-invalid-hash posters still displayed. Missing title and year were each reported 5 times, missing genre once. No structural fallback on any plot. Replacing the art or display title did not reroll the form.
- These are synthetic controls for the palette rule, not a survey of libraries. [P01](../P01-jellyfin/RESULTS.md) separately found valid current-tag hashes for 3/3 and 2/2 available tagged images in two small restricted views. That does not establish general coverage or perceived harmony. Keep the family fallback; reconsider a bounded sampler only if a wider evaluation justifies it.

## Renderer and boundaries

| Three.js counters | Geometries | Textures | Programs | Draw calls | Triangles |
|---|---:|---:|---:|---:|---:|
| Initial idle after clearing `art-deco-01` | 4 | 2 | 2 | 0 | 0 |
| Cycle 1 peak (five plots) | 10 | 12 | 4 | 1,113 | 14,276 |
| Cycle 1 returned idle | 10 | 2 | 2 | 0 | 0 |
| Cycle 2 peak (same five plots) | 10 | 12 | 4 | 1,113 | 14,276 |
| Cycle 2 returned idle | 10 | 2 | 2 | 0 | 0 |

Geometry uploads are lazy: the 9 shared shapes and 1 panel plane remain available until teardown. Poster and sign textures do **not** accumulate one set per fixture. Individual street views used 193–411 draw calls and 3,322–5,694 triangles; the five-plot lineup is deliberately inspectable rather than batched. These are frame counters on SwiftShader, not frame times, heap/VRAM measurements or evidence for 20,000 buildings. Physical GPU, mobile hardware, regional eviction, gameplay and context loss during playback: **NOT TESTED** here.

The browser verified bytes and MIME types for 143 static responses across 24 resources, including the original images. Storage observation started before app initialisation. All measured local/session storage, cookies, IndexedDB, caches, service worker and OPFS counts were zero at ready, before reload and after reload. Changing the fixture and reloading returned to `art-deco-01` at street level. A separate control exercised the real selectors, keyboard Next, mode buttons, 390 px layout and descriptor access with WebGL 2 unavailable. This was Chromium viewport emulation, not accessibility or mobile certification.

Strict typecheck and 129 unit tests passed. The built P01/P06 entries passed all 24 existing browser fixture tests. Their build guards found no Workshop or Three.js module. The seven-file P06 candidate tree hash remained `3ccb708d688444059f9be54fa51ff63a89cb99f62668c0ffa133346b9ca2f8ae`, identical to accepted P06. No stock bundle, server package or generated client payload is published here. Three.js 0.187.0 (MIT) is pinned and included **only in the separate Workshop build**. Its preview-engine chunk exceeds Vite's 500 kB warning threshold; there is no corresponding client chunk.

## Decision and follow-up

Keep the pure descriptor, per-family ownership, integer centimetres, named versioned choices, independent oracle and separate Workshop as reuse candidates. The generator rejects unsupported envelopes; it is not a general town planner. The fixture selectors, capture hooks, full-batch validation and one-mesh-per-part diagnostic scene are **not** production patterns. Do not introduce a new service, persistence, runtime AI, or per-film overrides to improve an unattractive result.

M09's isolated building component is supported on the tested pair; layout still belongs to P03. M03/M04 and the building contribution to M11 remain **PARTIAL** against the detailed fixture rubric. A five-building lineup does not pass M02/M05, integrated interaction or P04. The reviewer accepted the checkpoint and authorised P03. If the visual test fails, record IDs and reasons, change the family rule and rerun all 100, not just those IDs.
