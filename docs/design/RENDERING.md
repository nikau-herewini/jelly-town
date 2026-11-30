# Rendering, interaction and resource lifetime

Implements the design boundaries of T05, T06, T09-T12 and T15-T16; no renderer or benchmark exists yet. The [generator](WORLD_GENERATION.md) describes a building. This subsystem decides what to draw at a particular time. It must not decide who may access a movie or whether playback works.

## View lifecycle

The production shell owns the player and DOM before loading the optional world module. If the user wants exploration, import the renderer and attempt to create one WebGL 2 view. Feature detection is not proof of a working context; handle creation failure. Workshop uses the same view for a selected preview or sequential captures. A contact sheet does not need a context per building.

| Transition | Required action |
| --- | --- |
| Mount | Accept a canvas, validated plan/asset access and intent callbacks. Create local scene, camera, size observer, resource registry and a single frame owner. No SDK login or playback bootstrap. |
| Activate/update | Convert integer-centimetre plans to region-local metre geometry. Consume changes to desired regions, quality or authoritative plan revision. Update transforms directly; emit only meaningful preview/selection changes to the UI. |
| Resize/quality change | Resize drawing buffer with a capped device pixel ratio. Change detail/resolution without altering geographic positions, proxy identities or access rights. |
| Suspend | Stop optional generation/uploads, rendering and ambient work in fullscreen or when hidden. Clear held input; on return do not integrate the entire elapsed gap. |
| Context lost | Stop drawing and invalidate GPU handles. Keep authorised descriptors and the independent DOM player. Offer retry/reconstruction from memory or continue browsing without 3D. |
| Dispose | Stop frame loop/listeners first, invalidate pending jobs, detach controls, release region leases and owned resources, revoke object URLs and dispose the view. Teardown must tolerate partial mount and repeated calls. |

A pending artwork or geometry job carries both account/plan revision and a view/region generation. If ownership changes before completion, release its result instead of attaching it to a new view. Cancellation alone does not prevent a late completion.

## Scene and resource representation

Use template geometries with shared material roles for nearby families. Batch recurring components by **region, geometry, material and detail level** where measured useful. Per-instance transforms/colours can represent windows or trim without one draw call per part. Keep unusual near silhouettes, readable signs and poster frames individually addressable where needed. A batch is not an entity: maintain a mapping from active interaction proxies to media IDs. Do not raycast every rendered window in a district; a single large instanced draw does not imply cheap per-instance picking.

Start with restrained ambient/sky and directional light, coherent low-poly shading and limited shadow casters. Use emissive-looking windows rather than a dynamic light per window. Additional shadows/postprocessing are optional quality costs. Keep shared geometry immutable while in use; bound unique mesh and material instances. Prefer repeatable shape/colour variation to unique high-resolution façade textures.

### Artwork, materials and signs

- A descriptor references a tagged, authorised primary image. The media adapter obtains a size appropriate to the view, restricted to the installation. Treat HTTP/permission failure as a placeholder, not a reason to download from a metadata link. The DOM panel and texture loader can share an account-scoped source handle where useful, not a stored URL or disk cache.
- Use the matching BlurHash DC colour when available, quantised into curated family swatches. Do not parse arbitrary tag strings as colours. For missing/invalid hashes use a deterministic family swatch; assess coverage in P01. Palette choice is independent of GPU and frame timing. Preserve poster aspect, letterbox or adapt the architectural frame; do not stretch an image to fit a wall.
- Keep a bounded set of material variants, near text/sign resources and texture size tiers. Tag colour textures (e.g. posters) with the correct sRGB input colour space; non-colour data is not a colour texture. Let Three.js convert into/out of its working space rather than applying gamma twice. Keep readable contrasts after lighting. A distant outline does not need title glyphs or a decoded poster. Full titles are always available in details.
- Bundle base textures, fonts, models, audio and licences. Prefer static imports or intentional target-local public assets. No runtime content marketplace, CDN or external AI. Original library media/artwork comes from Jellyfin, not the release archive.

## Streaming and scheduling

The catalogue/parcel index covers the library. The desired active set comes from view and travel direction. Use distinct enter/exit thresholds to prevent a small motion causing repeated rebuilds. Choose budgets for CPU time, concurrent fetch/decode, draw calls, active regions, dirty uploads and texture/geometry residency on measured hardware. Bound queues as well as caches. Units and thresholds are documented tuning data, not part of a movie's seed.

| Relevance | CPU/GPU work |
| --- | --- |
| Immediate | Full building composition, readable signs, appropriate poster, interaction bounds. |
| Nearby | Simplified masses and recurring parts; omit small props and unnecessary texture tiers. |
| Distant visible | Recognisable low-cost outline; no per-poster decode. |
| Outside | Index/plan only. No scene nodes or GPU lease just because an item exists. |

Budget work in short resumable jobs. Priority is input/media, destination collision shell, nearby salient geometry, then cosmetic detail. Fast travel cancels obsolete work; show progress until the destination has a safe arrival surface. Do not drop the resident into an empty region. If work overruns a frame budget, postpone optional tasks or lower detail/resolution. Automatic/adaptive/manual presets can evolve from measurements; they are session-only. Worker offload is a measured option for pure generation, not a requirement or a substitute for upload budgets.

## Disposal and measurement

A region owns its draw instances; a registry tracks leases on shared geometry, materials and textures. On eviction detach instances, remove selection mappings and release leases. Dispose geometry/material/texture/render target separately at last use. Material disposal is not texture disposal. Close owned `ImageBitmap`s, revoke owned object URLs, disconnect controls/observers and release event handlers. A lost context, logout, cancelled decode and failed creation all need cleanup paths. Do not evict an active player's element or HLS loader when releasing world textures.

Record CPU descriptor counts, active regions/instances, render calls/triangles, allocated image dimensions and renderer geometry/texture counts. A decoded RGBA8 estimate is width x height x 4 bytes before mipmaps, alignment, driver allocations and CPU copies; compressed network size is not residency. Neither `renderer.info` nor JS heap alone measures total GPU memory. Compare warmed routes over repeated cycles and use device/browser tooling where available. No product telemetry is required.

## Controls, focus and later activity

The kinematic walk controller consumes the plan's pedestrian boundaries/elevations and simple obstacles. Test a swept circle with nearby bounds, slide, cap steps and reset after lost focus. Use comfortable defaults and bounded yaw/pitch input; optional pointer lock requires a gesture. On denial, support drag look and direct DOM browsing. On unlock or panel entry clear motion and release capture; recapture only after explicit user action. Gaze uses distance, view direction, occlusion and short dwell; walking past never opens a full panel. An explicit action produces a media ID, not a mesh reference. Changing LOD cannot bypass a wall or make a title unselectable.

Later weather/NPC visual updates consume a bounded region scheduler, not global per-object timers. Freeze time for Workshop shots, reduce density under load, pause on suspension and duck ambient audio. Roles/dialogue emit allowed application actions. No runtime AI, persistent NPC state or media restriction due to weather/time.

## Evidence and sources

[Three.js renderer](https://threejs.org/docs/pages/WebGLRenderer.html), [instancing](https://threejs.org/docs/pages/InstancedMesh.html), [colour management](https://threejs.org/manual/pages/color-management.html), [explicit disposal](https://threejs.org/manual/pages/how-to-dispose-of-objects.html), [Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API). [P02/P04/P05](../VALIDATION_PLAN.md) must validate appearance, frame time, residency, pointer-lock failure, context loss and playback priority. Absence of visible glitches in one screenshot is not release evidence.
