# Deterministic world and building generation

Technical contract for T06-T09, with colour inputs from T10 and execution limits from T11. The [building design](BUILDING_DESIGN.md) is the art contract; this document describes how to produce and inspect it. See the [decision log](../TECHNICAL_DECISIONS.md) for alternatives.

## Data and ownership

```text
authorised item summaries --> canonical catalogue --> street graph + parcel index
                                                        |
item metadata + rules + assigned parcel ----------------+--> building descriptor
                                                                  |
                                         Workshop validator / map / collision / renderer
```

The catalogue adapter strips SDK types. Use a server/item key, media type, explicitly ranked genres, release period, relevant production/collection metadata and tagged primary artwork reference where available. Separate status fields and display text from identity. A building descriptor contains an artwork reference, never a token or signed URL. Use only the inputs appropriate to a choice: a translated description must not cause a different roof. No external content classification or runtime AI.

For v0.1 only movies enter the town. Later series, albums and books are top-level entities; episodes, tracks and chapters remain in the parent interface. Existing favourites, recent progress and permissions can change UI without a geometry rebuild. Permission loss removes the item, art and associated interaction immediately; a changed visible plan must not leave stale selectable media.

## Reproducibility protocol

1. Identify the schema and relevant rule versions. Give layout templates, family composers, part catalogues and palette rules explicit compatible versions. Treat a selected build-time content pack as part of the inputs.
2. Encode fields by a fixed schema: type/presence, byte length and UTF-8 bytes, or fixed canonical integer representation. Distinguish absent from empty. Use a documented Unicode normalisation form (NFC for human-authored labels), stable numeric bounds and full server-issued IDs. Do not use translated labels when a stable genre/collection key exists. Preserve semantic order such as primary genre; otherwise deduplicate and sort by a specified non-locale comparison. Never depend on JSON property enumeration from a server response.
3. Derive named samples from domain, relevant rule version, stable entity key and choice name (plus an explicit part/slot index if repeated). For example, `building / art-deco-v1 / item-key / roof` and `... / bay / 2` are distinct encodings, not ambiguous string concatenations. Use unsigned 32-bit FNV-1a over those bytes (offset 2166136261, XOR each byte, multiply modulo 2^32 by 16777619). Freeze conversion from an unsigned value to integer weighted catalogue intervals in golden vectors. Never rely on `Math.random()`, ambient clocks, default locale collation or a global draw counter.
4. Use full keys for identity, ownership and tie-breaks. A hash collision may give two buildings the same detail choice; it must not merge their media IDs. Do not seed all buildings from the entire catalogue. Use membership for layout only where it matters. Status, camera position, quality preset and async completion order are never architecture inputs.
5. Compare canonical fields/integers, not screenshots, for equality. Avoid implementation-dependent floating-point decisions at placement boundaries. Keep render interpolation and animation time out of descriptors. Late artwork can replace a temporary presentation fallback when the same tagged input arrives; it must not reshuffle plots.

Changing a rule version can intentionally change output. Require a focused descriptor diff and street-level review. An added optional part should not perturb unrelated named choices. Determinism means equivalent inputs, not uniqueness of every silhouette or permanence across arbitrary catalogue edits. See [FNV specification](https://www.rfc-editor.org/rfc/rfc9923.html).

## Plan space and interfaces

Use right-handed axes: +X east, +Z south, +Y up. Store canonical plan coordinates, extents and elevations in signed integer centimetres within documented safe-integer bounds. Express template orientations/connector transforms with fixed conventions; quantise plan results before spatial tests. Movement and rendering use metres. The parcel's local frame defines the front edge, outward entrance normal and transform into the plan. Apply it once to massing, posters, entrances and bounds. Do not estimate alignment by reading back rendered meshes.

| Data | Required meaning |
| --- | --- |
| Road node/edge | Stable graph IDs, centreline or polyline, end connectors, grade, reserved road and pedestrian widths. Pavement connects across edges and crossings. |
| Parcel | Owner region, stable parcel key, usable footprint/envelope class, frontage segment, entrance connection and clearance to neighbours. |
| Region | Spatial addressing/streaming unit, not a neighbourhood. Half-open coordinate bounds; floor division on both positive and negative positions. Bounds queries include objects crossing an edge, with one canonical owner. |
| Building descriptor | Media key and versions, local masses/part transforms, material roles, frame/title/entrance anchors, collision proxies, simplified silhouette and extent. Not a `THREE.Object3D`. |

Map, Workshop, collision and render transforms must agree at corners and negative coordinates. Region origins reduce float magnitudes at the renderer boundary; defer moving the camera-relative origin unless far-region precision actually fails. Region width, pedestrian radius, grade and frontage classes are tunable inputs, not browser-dependent random choices.

## Street planning pipeline

1. **Collect a lightweight index.** Publish authorised browse rows as pages arrive. Deduplicate by key. Freeze a canonical catalogue revision for placement, with an account epoch. A sequence of Jellyfin pages is not a server transaction: on detected changes, refresh rather than promising an atomic live snapshot. Never allot permanent plots in response order.
2. **Establish a connected spine.** Start with a safe arrival point and a gently bending street. Select compatible template variants with named samples. Templates describe connection sockets, road/pavement edges, reserved crossing space and extendible ends. Connect local blocks to that graph; a tile boundary alone is not a pedestrian link. Check sockets on both sides before occupying plots. Optional scenery comes after connectivity.
3. **Assign stable grouping inputs.** In the movie slice, prefer meaningful genre neighbourhoods, with a mixed group for missing/unmapped genres and collection runs where compatible. Use full IDs for final ties. Keep expansion within a group's reserved street/block direction where possible; extend with another connected block rather than globally re-centring the town. Define deterministic conflict ordering when two extensions compete. This is a best-effort churn policy, not a guarantee for all library changes.
4. **Fit terrain around circulation.** Generate mild elevation profiles. Grade street and pavement together; fit parcel foundations to frontage. Reserve continuous width, corner clearance and a safe entrance-to-walkway approach. Reject a template/grade that would disconnect the graph; use a known-valid gentler block. Rivers and bridges later must preserve the same path contract.
5. **Fit plots before architecture.** Parcel owners reserve non-overlapping envelopes with setbacks. Select compatible scale classes by frontage and style, never by favourites/popularity. Place each represented item once. Expose an ID-to-plot lookup without creating a mesh. If no approved fallback fits, report a planning error and keep the movie directly accessible; this is not a successful walkability test.
6. **Publish a coherent revision.** Generate active descriptions on demand. Keep planned connectors, entrances and collision proxies available before entering an area. On library change, avoid repositioning an active session onto an obstacle; move to a safe point if necessary. No history survives reload. Full geographic coverage is distinct from simultaneous rendering.

## Family composition

Each family is ordinary typed source using compatible parts, not a plugin downloaded at runtime. Define allowed metadata weights, footprint classes, massing variants, roof profiles, façade rhythms, material roles, anchors and optional details. Parts specify supported dimensions, sockets/orientations, intentional intersections and clearances. A window must fit its wall bay; trim may intentionally touch a wall but must not block the door. New families implement the same output contract and can be evaluated in isolation.

Compose foundation and main volume first. Add compatible wings/setbacks and roof. Reserve a reachable entrance, a visible frame preserving the poster's aspect ratio, and title space before placing optional props. Use secondary genres, release period and relevant cultural/collection metadata as compatible cues, not stereotypes or mandatory title-specific models. A family variation should read differently at eye level even with posters hidden. Assign palette roles separately, then produce collision bounds and a simplified outline from the same masses. LOD may omit ornament, not move the entrance or change the parcel.

Omit a non-fitting optional component. Use a known-valid family/plot fallback if the full composition fails. Count and classify expected missing-data fallbacks separately from unexpected structural ones; never loop until a lucky random combination appears. Check finite coordinates/normals, valid indices/triangles, supported sockets, legal overlaps, unclipped visible signage, bounds and pedestrian clearance. Render-only tessellation checks supplement, not replace, descriptor checks.

## Cost and evidence

One lightweight row/parcel per represented item and a canonical sort are acceptable design costs to measure. Avoid all-pairs geometry collision tests: use parcel reservations and regional bounds with neighbour checks. Only active parcels need full descriptions, meshes or artwork. Never serialise seeds, cached regions or generated models to client storage. Build-time fixtures/baselines are source inputs for developers only.

[Validation plan](../VALIDATION_PLAN.md): P02 checks 100 or more representative cinemas, missing data and visual diversity. P03 verifies connectors, containment, reachability, reload/order equivalence and churn. P04 checks that detailed cost depends on the active set, not library cardinality. If canonical-index preparation delays the first street, preserve progressive browsing and measure paging/sort/scheduling separately before changing generation semantics.
