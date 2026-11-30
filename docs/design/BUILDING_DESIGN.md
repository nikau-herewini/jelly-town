# Jelly Town — Procedural Building Design

Status: agreed design direction, with illustrative component suggestions. Authority: PRD §§5–7 and Decision 00. This is a visual/generation contract, not a choice of rendering framework or algorithm.

## Building contract

One accessible top-level movie, TV series, album or book maps to one distinctive cinema, television studio, record shop or bookshop respectively. Seasons, episodes, tracks and chapters belong to parent interfaces. The building must have a unique, legible silhouette, coherent composition, prominent original artwork, readable title and reachable interaction point. It must fit its plot and never obstruct paths. Missing metadata/artwork must produce a pleasant generic building/placeholder rather than failure.

## Architectural catalogue

The catalogue contains ten families, implemented progressively. For the initial movie slice, select a representative subset (four or five was suggested, not mandated).

| Family | Silhouette and components | Typical influence |
|---|---|---|
| Art Deco | Stepped massing, geometric façades, marquee, vertical ornaments | Classic cinema, crime, romance |
| Futuristic | Curves or angular volumes, dome, metallic panels, restrained luminous accents | Science fiction |
| Medieval fantasy | Towers, steep roofs, stone, timber framing | Fantasy, adventure |
| Gothic | Pointed windows, dramatic gables, darker restrained palette | Horror, mystery |
| East Asian | Regionally coherent rooflines, wood, lanterns | Relevant cultural/period metadata |
| Retro American | Rounded corners, nostalgic storefronts, colourful marquee | Comedy, period cinema |
| Contemporary | Clean volumes, large windows, modern façades | Documentary, action |
| Storybook cottage | Warm materials, irregular gables, gardens | Romance, animation |
| Industrial | Brick, exposed structural motifs, warehouse volumes | Action, crime |
| Whimsical | Playful proportions, rounded or imaginative forms | Animation, fantasy, comedy |

Historical, western/frontier and rustic treatments are variations within this catalogue, not mandatory extra families. Cultural influences should be appropriate to the available metadata, not reductive stereotypes. Genre mappings are hints, not a rigid classifier.

## Metadata contract

| Input | Influence |
|---|---|
| Media type | Function, primary façade and interaction identity |
| Primary genre | Family selection |
| Secondary genres | Compatible motifs and accents |
| Artwork | Harmonised palette |
| Release year | Period cues |
| Production country | Optional appropriate regional cues |
| Collection/franchise | Shared motifs and neighbourhood affinity |
| Artist/author | Grouping and relevant details |
| Stable media identifier | Reproducible individual variation |

Use the fullest relevant authorised metadata available; missing values get deterministic defaults. Do not require external AI or make network calls to identify media themes. Specific examples below are art-direction illustrations, not mandatory hand-modelled exceptions: a space film may suggest an observatory dome; a retro time-travel film may suggest a clock motif and nostalgic marquee; a fantasy story may suggest a turf roof and round entrance. Different films within one genre should still vary.

## Modular anatomy and composition

1. Plot and foundation: fit road frontage, terrain and circulation.
2. Main volume: coherent proportions, width, depth, height and floor count.
3. Secondary volumes: wings, towers, bays or setbacks where compatible.
4. Roof: family-appropriate gable, flat, dome or other permitted variants.
5. Façade: windows, doors, storefronts, trims and compatible material combinations.
6. Identification: visible primary poster, title, entrance and optional marquee.
7. Details: lights, awnings, ornaments, planting, benches or signs.

Variation should affect silhouette, massing, roof, façade rhythm, materials and props, not only colour. Define compatible combinations within each family; avoid floating roofs, blocked doors, intersecting ornaments and random cross-family mixtures. Small, medium and landmark-scale forms should share the same resident-scale design language. Size follows architectural needs, not favourite status or popularity.

## Artwork and colour

Use actual Jellyfin artwork, preserve its aspect ratio and keep it legible. Poster frames adapt to family style. A missing poster receives a generated placeholder with title or media-type cue. Artwork colours guide a restrained set of base, secondary and accent colours; harmonise saturation and luminance with the town palette. Dark genres may be atmospheric without making entrances unreadable. Status indicators must have non-colour cues and must not alter fundamental geometry.

## Determinism and placement

The same stable identifiers, relevant metadata, artwork inputs and generator version must yield equivalent appearance and placement. Do not use processing order, frame timing or uncontrolled randomness as identity inputs. Playback progress and favourites must not affect fundamental building geometry. Library membership, metadata, artwork and generation-rule changes may legitimately change results; minimise unnecessary relocation but do not promise absolute stability without placement history.

Generate lightweight descriptors and instantiate detail as needed; distant simplification must preserve identity and geographic layout. All generated state and caches are in memory only. Do not persist seeds, descriptors, meshes, placement records or generated artwork. Development-time AI and bundled static assets are allowed; runtime AI is excluded from committed scope.

## Jelly Workshop review

Internal tool only. Suggested views: family/component browser, single building preview, metadata fixture preview, variation gallery, street composition, lighting/night view and performance inspection. Compare many seeds and metadata combinations, including missing fields, long titles and unusual artwork. Inspect at street level and from a distance. Export development assets into source/build inputs, never require Workshop in production.

## Visual acceptance rubric

| Check | Acceptable | Reject |
|---|---|---|
| Silhouette | recognisable family and meaningful variation | identical boxes with swapped posters |
| Composition | compatible roof, walls, openings | floating/intersecting or blocked elements |
| Colour | artwork-inspired harmonious palette | raw oversaturated or unreadable surfaces |
| Identity | readable title, artwork and entrance | cropped/distorted poster or hidden door |
| Streetscape | coherent scale, accessible plots | overlap, inaccessible frontage, chaotic scale |
| Repeatability | equivalent inputs reproduce results | random changes on reload |
| Performance | distance-appropriate detail | unnecessary full detail for entire library |

See `../ACCEPTANCE_CRITERIA.md` for test evidence requirements and `../ROADMAP.md` for release scope.
