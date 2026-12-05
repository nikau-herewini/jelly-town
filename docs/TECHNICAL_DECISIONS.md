# Jelly Town technical decisions

[PRD.md](../PRD.md) is the product authority. Product Decision 00 (PRD §2) governs every technical decision. The [product decision record](DECISIONS.md) is separate. An accepted technology choice is not evidence that a device, server version or deployment is supported.

T01-T20 were confirmed on 2026-11-30. See the [architecture](ARCHITECTURE.md) for the integrated design and the [validation plan](VALIDATION_PLAN.md) for P01-P06. The choices below are accepted design directions, not implementation authorisation. See the dated evidence below for T19's official-admin layout; approval of the design alone is not compatibility evidence.

**Validation status:** The [validation report](VALIDATION_REPORT.md) tracks evidence separately from decision history. At Phase 3 intake no prototype had run. The original decision text below records the requirements at acceptance, not current test results.

**P01 evidence update ([run and limits](validation/P01-jellyfin/RESULTS.md)):** T03's auth, restricted movie projection and T13's direct/HLS playback/reporting pass for the named root installation, browser and synthetic sources. T04 has account-fencing evidence, not view-continuity evidence. T10 has tagged poster/hash counts, not a validated palette or GPU budget. T01/T02/T18 have a checked non-3D build and real/fixture test separation. P01 verified only T19's root installation identity; it did not exercise replacement, prefix, admin, upgrade or rollback. No decision is promoted to universal compatibility or production readiness.

**P06 evidence update ([installed matrix and limits](validation/P06-deployment/RESULTS.md)):** the existing server served the static client under both tested mounts. The matching stock web tree worked intact below `official/`, including an independently authenticated dashboard, lazy libraries page and refresh. Its session survives a Jelly Town account switch. T03/T13 have restricted HLS and auth-restore evidence at the tested prefix; T01/T02/T17/T18 have payload, build-boundary and installed-browser evidence, not a Demo Town or Workshop implementation. See the separate rollback, upgrade and redistribution dispositions; do not infer a supported version range.

**P05 evidence update ([measured handoff and limits](validation/P05-interaction/RESULTS.md)):** on the restricted 12.4.0/Chromium pairing, retaining one session-owned video across presentation changes worked for Direct and HLS, including genuine loss of the optional renderer. The default DOM path fetched no Three chunk; the opt-in failure path fetched it, recovered focus and still played. This supports the ownership split in T04/T05/T11-T14, not general hardware performance or a human accessibility verdict.

## T01 - Frontend technology stack

**Status:** Accepted (2026-11-30). Deployment, playback and performance claims still require validation.

**Context.** The First Street needs two experiences: a procedurally generated cinema street and an accessible movie browser/player. Failure to load the street must not disable the player. Building designs must also be inspectable in Jelly Workshop independently of the town.

**Relevant product requirements.** PRD §§2, 6, 10.7, 19-23 and 28; [acceptance criteria](ACCEPTANCE_CRITERIA.md) A01-A07, M03, M07-M09. The first release needs a small movie neighbourhood and basic non-3D access, not the complete JellyPad, ten families or proof of 20,000-building scalability.

**Accepted approach.**

- Use strict TypeScript and Vite to build static HTML, JavaScript and CSS. Type-check separately with `tsc --noEmit`; the bundler transpiles but does not check types. Pin build tools and commit a dependency lockfile when implementation starts. No build tool or JavaScript server runtime is required in production.
- Use client-rendered React DOM and plain CSS for the conventional interface. Make login, browsing and playback usable without importing or initialising the renderer. Keep playback lifetime independent of the world view.
- Load Three.js separately for 3D exploration. Use it directly, without a UI-to-scene framework. Generation produces deterministic data descriptions independent of React, Three.js objects and GPU availability. The town and Workshop can consume the same descriptions. Keep camera movement and per-frame transforms out of React updates.
- Bundle application code and assets locally. Neither the stack nor an integration may introduce application persistence, runtime CDN dependencies or a new production service. The authentication exception remains narrow.

**Alternatives and trade-offs.**

| Alternative | Benefit | Reason not selected |
| --- | --- | --- |
| Native browser modules without a bundler | Less build tooling | Leaves portable dependency and asset packaging to the project. A static build is useful for both the first street and later content. |
| Native DOM with TypeScript | Smallest UI dependency surface; enough for a few screens | As media panels and Workshop grow, more update, focus and teardown conventions must be maintained by the project. |
| Preact | Smaller component runtime with a familiar model | React DOM provides one conventional component target without needing to check React-specific integrations for compatibility. The additional startup cost must be measured, not dismissed. |

**Rationale and consequences.** Typed generation inputs and outputs can be tested without a UI, server or GPU. Contributors can change cinema families without touching view lifecycles. React provides a component model, not accessibility or performance guarantees: use semantic controls, manage focus and test keyboard-only browsing. The 3D layer owns its frame loop and must release its resources. Neither world generation nor renderer initialisation may gate direct media access. Detailed module ownership (T02), Jellyfin integration (T03), state (T04), renderer design (T05), playback (T13) and deployment compatibility (T19) are separate decisions. No state library, Jellyfin SDK, player library, browser matrix or exact dependency version is selected here.

**Technical references.**

- Vite: [static builds and relative base paths](https://vite.dev/guide/build.html#relative-base); [TypeScript transpilation vs type checking](https://vite.dev/guide/features.html#typescript).
- [React DOM client root](https://react.dev/reference/react-dom/client/createRoot); [Preact documentation](https://preactjs.com/guide/v10/getting-started/).
- Three.js: [`WebGLRenderer` uses WebGL 2](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js#L58-L63). This requirement applies to that rendering path, not to media browsing.
- Jellyfin: [server base-URL mapping and static web-directory mount](https://github.com/jellyfin/jellyfin/blob/v12.4/Jellyfin.Server/Startup.cs#L173-L219). This is source evidence, not a tested server compatibility matrix.
- Upstream licences: [React](https://github.com/facebook/react/blob/main/LICENSE), [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) and [Vite](https://github.com/vitejs/vite/blob/main/LICENSE) are MIT; the [TypeScript compiler](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt) is Apache-2.0. Audit the actual build, notices, assets and any retained official client before distribution; Jelly Town's MIT licence does not relicense them.

**Required validation (not performed).**

- P02: use the same generation rules for isolated building previews and street-level evaluation. Verify that producing descriptions does not require a renderer.
- P04: measure startup, active rendering cost and resource release on representative integrated graphics; use large synthetic libraries before making scalability claims.
- P01/P05: test real movie selection, playback and progress reporting. Test the non-3D path without loading the Three.js chunk and after renderer creation fails. Closing or failing the world view must not terminate playback.
- P06: serve the static build at the normal web path and under a Jellyfin URL prefix. Check initial and lazy asset requests, API URLs and access to the compatible official administration client. Relative build URLs solve only asset addressing, not authentication, API routing or administration packaging.

## T02 - Repository and module structure

**Status:** Accepted (2026-11-30).

**Context and relevant product requirements.** The same cinema family must work in an isolated Workshop preview and on the production street. In contrast, the movie browser and player must work even when no street can be rendered. See T01, PRD §§2, 6, 21-23 and 28, the [building contract](design/BUILDING_DESIGN.md) and acceptance criteria A01, A05, M03 and M08.

**Accepted approach.** Keep one repository, one private build package and one lockfile. Organise modules by responsibility rather than by file type. Build two independent HTML entries from shared source. `apps/client/` produces `dist/client/` for the Jellyfin web directory; `apps/workshop/` produces `dist/workshop/` for internal preview and evaluation. Do not ship the repository, the parent `dist/` directory or the Workshop output as the Jellyfin client. Official administration packaging remains a separate compatibility question for T19.

| Source boundary | Ownership |
| --- | --- |
| `apps/client/` | Wires the production media adapter, player and UI. Loads exploration separately; translates interactions into media IDs and actions. |
| `apps/workshop/` | Wires the same generator and renderer to development fixtures and review views. No live login or production bootstrap is needed to preview a cinema. |
| `src/media/` | Plain media types and narrow operation interfaces. No server DTOs, browser player, scene objects or UI components. |
| `src/jellyfin/` | Implements media operations; handles authentication and maps user-authorised responses into application data. |
| `src/playback/` | Owns the browser player lifetime and uses the media interface for reporting. Neither a panel nor a world view owns the session. |
| `src/generation/` | Building families and street layout. Explicit data in, deterministic descriptions out, including geometry-independent features such as footprints, entrances and poster anchors. |
| `src/rendering/` | Consumes descriptions, creates Three.js resources and disposes of them. Does not need the player or exploration controls to render a building preview. |
| `src/ui/` | Accessible React controls, screens, panels and CSS. Receives media data and actions, not raw server responses or meshes. |

**Dependency rules.** App entries may import source modules, never the reverse. Generation must work without network access, DOM, React or Three.js. The UI and playback modules must not import the Jellyfin adapter or renderer; the client entry supplies the operations they need. The media startup path must have no transitive static import of Three.js. Workshop may consume production modules, but no production path (eager or lazy) may import Workshop or its fixtures. Keep public assets specific to the target: unreferenced files in a Vite public directory can still enter the output.

**Alternatives, rationale and trade-offs.**

| Alternative | Reason to consider | Reason not selected |
| --- | --- | --- |
| Multiple workspace packages | Package manifests express dependencies and units can have separate builds | No independent package release is needed for v0.1. One package reduces configuration and lets contributors change a generator and its preview together. Folder boundaries need automated checks instead. |
| Workshop in a separate repository | Independent releases and ownership | Version drift between the inspected and shipped rules would reduce the value of visual review. |
| Dev-server-only Workshop entry | No second optimised build to maintain | A separate static Workshop output can be inspected or tested without a dev server. Both targets must be checked as tooling changes. |

**Consequences.** Build boundaries do not add production services or storage. They also do not by themselves limit draw calls, exclude unintended assets or ensure accessible playback. Do not create empty future subsystems. Demo Town can later compose shared modules with licensed inputs (T17). Revisit package extraction for an actual independent consumer, release need or measured build problem. Detailed module APIs and validation tooling belong to subsequent decisions.

**Technical references.** Vite [HTML build entries](https://vite.dev/guide/build.html#multi-page-app), [public directory behaviour](https://vite.dev/config/shared-options.html#publicdir) and [output directory](https://vite.dev/config/build-options.html#build-outdir); [npm workspaces](https://docs.npmjs.com/cli/using-npm/workspaces/).

**Validation.** [P02](validation/P02-buildings/RESULTS.md) measured 100 matching headless, movie-projection and Workshop descriptors. The separate build produced a Workshop with no media client, and the P06 candidate tree remained byte-identical. Keep the import and emitted-bundle checks in subsequent builds; a future production town still needs integration evidence. In [P05](validation/P05-interaction/RESULTS.md) the default non-3D browse-to-play route requested no Three chunk and attempted no WebGL context; failed opt-in did request the lazy renderer before returning to the same DOM path. In P06 the client output is the sole Jelly Town payload; the separately retained official client is covered by T19. Verify both on an unmodified Jellyfin server under the candidate base paths. Do not infer those results from the folder layout.

## T03 - Jellyfin API integration and authentication

**Status:** Accepted. **Context and requirements:** T02's adapter must support existing accounts, user permissions, URL prefixes and the sole local authentication exception (PRD §§2, 17.5, 18, 23; A02, A03, A07, M01).

**Accepted approach.** Use the official TypeScript SDK inside `src/jellyfin/`. Pin a compatible revision; import the needed operations and convert DTOs to application data. Use one API instance per authenticated session. Resolve the same-origin installation prefix from the deployed web entry, verify `System/Info/Public`, and never discover arbitrary servers or forward credentials outside the installation. Authenticate by name with the MediaBrowser client/device header. Page user-scoped movie items, requesting only needed fields; only authorised item IDs can lead to artwork, buildings or playback. Handle missing data and paging duplicates. The server enforces permissions.

Use memory by default. Explicit opt-in may retain one installation-scoped login record (token and necessary server/device binding only). Never retain passwords, profiles, world state or settings. Validate server identity and `Users/Me` before restoring. On expiry, clear invalid credentials; on network failure offer retry without rendering unverified account data. On logout attempt `POST Sessions/Logout`, clear local auth and discard all account resources regardless of network outcome. Do not claim remote revocation on failure. Never log credentials, authenticated URLs or raw user data.

**Alternatives, rationale and trade-offs.** A narrow fetch adapter avoids Axios and has a smaller dependency surface, but places endpoint and schema maintenance on the project. Prefer the official generated operations; audit the exact SDK, its transport, URLs, defaults and MPL-2.0 obligations. The SDK is not the player or the application state store. Memory-only login reduces credential exposure but makes every reload a login; opt-in restoration accepts same-origin script exposure for returning users. No access to official-client storage is required.

**References and validation.** [Official SDK](https://github.com/jellyfin/jellyfin-sdk-typescript), [Api implementation](https://github.com/jellyfin/jellyfin-sdk-typescript/blob/master/src/api.ts), [OpenAPI](https://api.jellyfin.org/), [server header handling](https://github.com/jellyfin/jellyfin/blob/v12.4/Jellyfin.Server.Implementations/Security/AuthorizationContext.cs). P01/P06: verify SDK/server pairing, login/restore/expiry/logout, prefix handling, restricted accounts, stale responses, artwork and ordinary playback reporting. Check storage, outgoing requests, licence notices and initial bundle cost. Exact media URL authentication is subject to T13/P01; source review is not a compatibility test.

## T04 - Application state management

**Status:** Accepted. **Context/requirements:** PRD §§2, 10, 17.5, 18, 19; A06/A07, M07-M08. Account switching must isolate late results; closing a view must not close the player.

**Approach and rationale.** Scope controllers to one account session. Its media index owns normalised authorised items and outstanding work; the playback controller owns the media element and reporting. Views use local state/reducers for transient selection, focus and panels. Expose typed commands and stable read-only snapshots for React subscriptions. Keep camera/frame/GPU state local to exploration. No serialised store, global service locator or generic event bus. Future simulation gets its own owner.

**Alternatives/trade-offs.** One React context is simple but risks view-coupled lifetimes and broad updates. Redux Toolkit can coordinate more complex events, but does not solve cancellation, permissions or disposal and is not needed in v0.1. Controller ownership requires explicit teardown: invalidate session epoch, cancel work, stop/release resources and reject stale completions. T03 alone controls auth persistence.

**References/validation.** [React external-store contract](https://react.dev/reference/react/useSyncExternalStore), [local reducers](https://react.dev/reference/react/useReducer), [DOM cancellation](https://dom.spec.whatwg.org/#aborting-ongoing-activities). P01/P05: change accounts with pending requests, reload preferences and close views while playing. No cross-account state or stale responses; playback continuity within the same session.

## T05 - Three.js rendering architecture

**Status:** Accepted. **Context/requirements:** reusable Workshop previews, integrated graphics and media priority (PRD §§6, 10.7, 19, 21-22). **Approach:** one optional WebGL 2 world view, including a reusable Workshop preview. Take descriptors as input; mount, incrementally update regional batches, resize, suspend and dispose. Use shared geometry/materials and local instancing for repeated parts; keep unique nearby details where useful. Simple lighting first. Pause unnecessary world frames in fullscreen. Handle context loss independently of the DOM player; retry from descriptors or continue without 3D.

**Alternatives, rationale and trade-offs:** one mesh per part aids debugging but increases draw calls. One global batch complicates culling, picking and eviction. Regional batching adds ownership bookkeeping but permits bounded updates. WebGPU-first or dual backends expand the device/shader test matrix before a demonstrated need. Explicitly release unique GPU resources and release shared resources only at last use. No app-managed persistent caches.

**References/validation:** [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html), [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), [disposal](https://threejs.org/manual/pages/how-to-dispose-of-objects.html). P02 compare previews and street; P04 measure regional batch cost and resource release; P05 force context loss during playback. [P02](validation/P02-buildings/RESULTS.md#renderer-and-boundaries) observed equal warmed peak/idle resources in two 201-view cycles in one SwiftShader context. This is not a measured hardware GPU budget.

## T06 - Coordinates and world representation

**Status:** Accepted. **Context/requirements:** PRD §§2, 3.6, 4, 19. The map, streets, plots, collision and renderer must refer to the same town without persisted layout. **Approach:** right-handed, X east, Z south, Y up. Use signed integer centimetres for the canonical plan/elevations, explicit local-to-plot transforms and floating-point metres for movement and regional rendering. Roads form a connected graph; plots have footprints/frontage. Media identity is independent of coordinates. Use half-open region extents and floor division for negative positions; choose one owner for each object and query by overlapping bounds. Region tiling does not prescribe street shape.

**Alternatives, rationale and consequences:** global metre floats are simpler but need extra rounding rules at shared boundaries. A tile-only plan restricts organic roads. The integer plan adds a conversion boundary, not a visual detail limit. Use one scale in Workshop and town. Origin rebasing is deferred until measured precision requires it; it may affect rendering only.

**References/validation:** Three.js [up axis](https://github.com/mrdoob/three.js/blob/r187/src/core/Object3D.js) and [camera convention](https://github.com/mrdoob/three.js/blob/r187/src/cameras/Camera.js). P03/P04: test signed boundaries, shared anchors, overlap queries, alignment and farthest occupied region. No region size or supported world extent is asserted without measurement.

## T07 - Deterministic procedural generation

**Status:** Accepted. **Context/requirements:** PRD §§2.6, 3.6, 6.9; M09. Equivalent authorised inputs and rules must reconstruct equivalent descriptors. **Approach:** stable server/item identities; length-delimited canonical UTF-8 fields, explicit missing values, normalised text, canonical ordering with full-ID tie-breaks. Preserve meaningful order such as primary genre. Use domain/version/identity/choice labels and specified unsigned 32-bit FNV-1a for named variation samples. Use full identities, not hash outputs, for uniqueness. Version layout, building and palette rules independently. Never seed every entity from the entire catalogue. Progress, favourites, view quality, arrival order and frame time must not drive fundamental geometry.

**Alternatives/rationale/trade-offs:** a single seeded sequence is order-dependent; per-subsystem streams still shift with inserted draws. Named samples add labels and version discipline but isolate edits and permit random-access generation. Non-cryptographic collisions are permitted for variation, not conflation of items. Library and relevant metadata changes can change layouts. Artwork input and placeholder states must be explicit.

**References/validation:** [FNV specification and test vectors](https://www.rfc-editor.org/rfc/rfc9923.html), [32-bit multiplication](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/imul). P02/P03: encode golden inputs including non-ASCII and missing fields; compare canonical output across orders, reloads and engines. Test an added detail and status-only changes for independence. Do not require byte-identical GPU pixels.

## T08 - Terrain, roads and town layout generation

**Status:** Accepted. **Context/requirements:** PRD §§3-4, 19 and 28; M02/M05/M09. One coherent street is more valuable than an elaborate disconnected road network. **Approach:** connected, gently curved major spine and structured local block templates with matching connectors, pavement and reserved frontage. Grade the corridor before placing plots. Keep entrance-to-path clearance independent of props. Organise authorised catalogue rows into stable genre/mixed neighbourhoods and collection runs with ID tie-breaks. Assign from a canonical lightweight catalogue, not arrival order. Keep group expansion local and attach additional compatible blocks. Build visible details progressively; expose browsing during catalogue preparation.

**Alternatives/trade-offs:** a uniform grid is cheap but visually repetitive. Global tessellation or city simulation offers irregularity but not guaranteed reachable frontage or bounded local change. Templates are testable and editable in Workshop; variety and first-street latency require measurement. No permanent placement guarantee. Expand later to district-specific templates and validated bridges, without forcing future systems into v0.1.

**References/validation:** [world design](DESIGN.md), [Voronoi alternative](https://d3js.org/d3-delaunay). P03 verifies connectivity, slope, plot separation, deterministic growth and relocation rates. P04 measures first usable browse versus first street with a paged catalogue. No external map or saved planning state.

## T09 - Procedural building generation framework

**Status:** Accepted. **Context/requirements:** PRD §§5-7, 22, 27-28, M03-M04; architectural quality is central. **Approach:** a typed catalogue of reusable parts and pure per-family TypeScript composers. Input: plot/frontage, authorised relevant metadata, palette roles and named samples. Fit main and secondary masses first; select compatible roof/facade/details via typed attachments, dimension limits and clearances. Output: inspectable volumes, part transforms, footprint, entrance and clear path, poster/title anchors, material roles, collision proxies and distant silhouette. Separate status overlays. Omit incompatible optional parts; use a tested fit for each supported plot class on failure, with a counted diagnostic in Workshop. No unbounded retries.

**Alternatives/rationale/trade-offs:** complete prefabs are art-directable but repeat at scale. A custom grammar/DSL adds tooling, debugging and versioning cost. Typed family code is independently testable; share part contracts to prevent duplication. Start with representative cinema families; add the rest incrementally. Do not require AI or save outputs.

**References/validation:** [building contract and rubric](design/BUILDING_DESIGN.md). P02: at least 100 representative cases. Check valid finite geometry, indices, compatible attachments, footprint, entrances and poster proportions. Review silhouettes with artwork hidden, then identity and readability with artwork visible. Track failure/fallback rates, not only attractive examples. [P02 structural and visual evidence](validation/P02-buildings/RESULTS.md) supports plot-fitting and determinism for the fixed inputs. Fifteen recipes do not themselves prove meaningful variety; the gallery was accepted overall, without individual plate ratings.

## T10 - Materials, textures and asset management

**Status:** Accepted. **Context/requirements:** PRD §§2.7, 5.4, 6.6, 19, 24. Preserve artwork identity while limiting decode and GPU cost. **Approach:** shared local low-poly materials and detail textures, with versioned harmonious swatch roles. Use the optional BlurHash for the current authorised primary image tag: its integer DC colour guides the swatches. No hash, invalid tag or unavailable art: deterministic family palette; still show the original poster if available or a labelled placeholder if not. Preserve aspect ratio. Label colour versus non-colour textures correctly. Bound near poster/text resources in RAM, revoke object URLs and dispose textures. Maintain licences/provenance of bundled assets.

**Alternatives/trade-offs:** thumbnail analysis provides richer colours but costs bandwidth and decode work and needs cross-engine determinism checks. Per-building baked materials scale poorly. Fixed palettes lack artwork influence. BlurHash coverage and averages are not assured; review actual coverage and quality before accepting a release. No external services, per-title baked files or persistent caches.

**References/validation:** [Jellyfin schema](https://api.jellyfin.org/), [BlurHash DC encoding](https://github.com/woltapp/blurhash/blob/master/Algorithm.md), [Three.js colour management](https://threejs.org/manual/pages/color-management.html). P01 measures valid matching hash availability; P02 checks colour, contrast, legibility, fallbacks and repeatability; P04 measures decoded texture residency. [P02](validation/P02-buildings/RESULTS.md#identity-colour-and-fit) measured 80 current-tag and 20 explicit family palettes with 95 fitted posters and 5 placeholders. This does not establish colour quality for real libraries. If inadequate, validate a bounded deterministic sampler rather than silently changing the rule.

## T11 - World streaming, level of detail and resource management

**Status:** Accepted. **Context/requirements:** PRD §§10.7, 19; ordinary hardware, progressive availability and eventual 20,000-building validation. **Approach:** whole-catalogue lightweight index; bounded region jobs ordered by view/proximity and travel direction. Near detail and interaction proxies, mid simplified components, far silhouettes, absent regions index only. Hysteresis at LOD/eviction boundaries. Budget frame work, concurrent fetch/decode, decoded bytes and GPU resources; shared resources use explicit owners. Cancel or discard stale jobs on travel/logout. Pause optional work in fullscreen. Layout and media identity never vary with quality.

**Alternatives/rationale/trade-offs:** eager construction helps tiny fixtures but scales detail with total library size. Worker-first requires serialization, cancellation and upload scheduling. Start with resumable time-sliced jobs; move pure work to workers only on evidence. No shared-memory headers or persistent caches required. Exact budgets remain device-dependent.

**References/validation:** [Three.js cleanup](https://threejs.org/manual/pages/cleanup.html). P04 varies library size, revisits regions and records frame-time tails, queue latency, generation time, active detail, texture estimates and resource counts after eviction. Renderer counters are not a VRAM meter. P05 verifies playback interrupts optional work.

## T12 - First-person controls, collision and physics

**Status:** Accepted. **Context/requirements:** PRD §§8-9, 20; M05-M08. A comfortable walk to each entrance without requiring walking for media access. **Approach:** kinematic ground-plane circle, terrain height and eye height; swept movement against nearby descriptor bounds with sliding and bounded time steps. Discard accumulated background time. Sample visible in-range interaction proxies with obstruction checks, dwell for preview, require explicit action for details. Gesture-based pointer lock is optional; drag look and accessible browsing remain available. Release capture and clear held inputs on unlock, blur or panel entry. No automatic recapture; no default head bob, blur or shake. Future touch/controller inputs map to the same actions.

**Alternatives/trade-offs:** a navmesh is valuable for later routing but adds generation and update work. A rigid-body engine adds dynamics and tuning not justified by a walkable street. Kinematic movement depends on good proxy shapes and continuous collision tests; decorative mesh triangles are not the collision model.

**References/validation:** [Pointer Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_Lock_API), [Three.js raycasting](https://threejs.org/docs/pages/Raycaster.html). P03/P05 exercise corners, routes, dropped frames, focus loss, refused capture, gaze/explicit interaction and keyboard fallback. Speed, dwell and clearances require tuning.

## T13 - Media playback architecture

**Status:** Accepted. Transport, device and SyncPlay support require validation. **Context/requirements:** PRD §§2.5, 10, 17, 28; M07/M08. **Approach:** a session-owned native media element independent of view lifetimes. On explicit play/resume, negotiate PlaybackInfo with a conservative browser device profile, start ticks, permission and source constraints. Use a validated direct-play stream endpoint or supported remux/transcoding URL, never a filesystem path. Prefer compatible native playback; use a lazy locally bundled hls.js adapter for HLS where native handling is inadequate and MSE works. Catch playback refusal and decode/segment errors; offer bounded fallback and retry. Report actual start/progress/stop with item, source, play session, method and absolute position ticks. Avoid double-counting a transcoded resume offset. No persistent history or offline reporting queue.

**Alternatives/trade-offs:** native-only is smaller but limits HLS coverage; importing the official client player introduces unrelated client assumptions and licence coupling. The adapter adds Apache-2.0 notices, source switching and cleanup work. Prefer authenticated headers; where element/segment delivery needs an authenticated URL, restrict it to the verified installation, keep it transient and redact logs. Never use a privileged server API key. On stop destroy HLS resources and terminate supported transcoding resources. On abrupt tab loss final reporting is best effort. Preserve session/position across supported presentation changes; suspend world work in fullscreen. Later SyncPlay requires authorised groups, clock alignment and WebSocket commands; no shared world. Preserve individual playback if unavailable.

**References/validation:** [OpenAPI](https://api.jellyfin.org/), [Jellyfin codec support](https://jellyfin.org/docs/general/clients/codec-support/), [server auth](https://github.com/jellyfin/jellyfin/blob/v12.4/Jellyfin.Server.Implementations/Security/AuthorizationContext.cs), [hls.js](https://github.com/video-dev/hls.js), [SyncPlay controller](https://github.com/jellyfin/jellyfin/blob/v12.4/Jellyfin.Api/Controllers/SyncPlayController.cs), [official SyncPlay manager](https://github.com/jellyfin/jellyfin-web/blob/v12.4/src/plugins/syncPlay/core/Manager.js). P01/P05: direct and transcoded movie, authenticated segments, restart/resume/stop reporting and verified position in official client, fullscreen and failed world. Validate SyncPlay separately against supported versions at v0.5.

## T14 - UI component architecture

**Status:** Accepted. **Context/requirements:** PRD §§9, 15-16, 20; M06-M08. Accessible selection and playback must not depend on a working world. **Approach:** native semantic HTML in small React components, shared by directory and spatial entry. Exploration, passive preview, explicit details and consumption have explicit transitions. Preview never steals focus or starts video. Release capture and move focus on panel entry; restore a useful focus target on back. Trap focus only for actual modal tasks. Share responsive CSS tokens, readable typography, reduced-motion behaviour and accessible status/error components. Render bounded directory pages/rows; no per-title DOM tree at library scale. Future JellyPad views reuse the same components and media actions.

**Alternatives/trade-offs:** a headless widget library can help complex controls later but adds an unneeded early dependency. Canvas-only menus tie accessibility to graphics. Small native components minimise dependencies but require intentional focus and keyboard testing. All settings remain session-scoped.

**References/validation:** [interaction design](design/UI_DESIGN.md), [WAI modal pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/). P05/T18: keyboard and screen-reader browse/play/back without 3D, visible focus, modal/non-modal escape behaviour, reduced motion and accessible recovery. Automated checks alone do not prove AA conformance.

## T15 - Environmental simulation and NPC architecture

**Status:** Accepted. Implementation is deferred to v0.3. **Context/requirements:** PRD §§11-12, 17, 19. Optional atmosphere must not reduce permissions, access or playback quality. **Approach:** one session-owned scheduler for active regions, low-rate fixed decisions with visual interpolation, bounded resident count, simple waypoint/role behaviours and predefined dialogue issuing authorised media/navigation intents. Session clock and seeded parameters can be frozen for review. Weather and actors never change fundamental geography. Pause in background/fullscreen; limit catch-up, reduce density and duck ambient audio before affecting the player. No saved relationships, external weather, runtime AI or background service.

**Alternatives/trade-offs:** full ECS infrastructure is not justified for a bounded local population; independent actor timers complicate teardown and repeatability. The small scheduler requires clear budgets and route validation. No v0.1 simulation scaffolding.

**References/validation:** [world design](DESIGN.md), [Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API). At v0.3 verify actor counts, deterministic frozen fixtures, no catch-up storm or cross-account recommendations, and media access during every weather/dialogue state.

## T16 - Jelly Workshop architecture

**Status:** Accepted. **Context/requirements:** PRD §22 and M03-M05. Systematic art review must exercise the production generator without a private library or town bootstrap. **Approach:** internal fixture laboratory in T02's independent entry. Synthetic named cases carry version, authorised-shaped metadata, plot and palette. Run shared structural validation, present failed rule/part/fixture, preview one building with anchors, batch a variation contact sheet and inspect a short street at eye level. Reuse the same renderer sequentially; pin clock, camera, lighting, viewport and pixel ratio for comparisons. Baselines are reviewed development files, never production storage. Add future studios only with the corresponding feature.

**Alternatives/trade-offs:** Storybook can host UI fixtures but still needs a 3D harness. A DCC preview tests assets, not the composed browser output. Direct reuse costs a small tool UI but prevents preview drift and makes failures reproducible for isolated contributors.

**References/validation:** [building review rubric](design/BUILDING_DESIGN.md), [Storybook comparison](https://storybook.js.org/docs/writing-tests/visual-testing). P02 uses at least 100 inputs, records invalid/fallback counts and keeps representative successes and failures. P06/CI exclude the entire Workshop graph and fixtures from release output. The [P02 Workshop and rerun procedure](validation/P02-buildings/REPRODUCE.md) exercise one reusable renderer without a Jellyfin instance. Baselines are development evidence only.

## T17 - Demo Town architecture

**Status:** Accepted. Optional movie demo at P1, mature demo later. **Context/requirements:** PRD §§24-25, 28-29. Demonstrate media interaction without a private server, real account or third-party runtime service. **Approach:** separate static public entry/output with a demo adapter implementing the shared media interfaces; bundled fictional/licensed metadata, artwork and permitted sample playback. No SDK login or Workshop diagnostics. Clearly identify temporary RAM-only actions. Record provenance and redistribution rights. Never imply that local demo playback tests transcoding, progress sync or SyncPlay.

**Alternatives/trade-offs:** a production demo flag risks mixing assets/credentials; a public Jellyfin instance requires operations and accounts and is not needed. Separate output adds a small build target but permits network and content isolation. No v0.1 P0 entry or asset collection.

**References/validation:** [roadmap](ROADMAP.md), [branding](design/BRANDING.md), [privacy gate](ACCEPTANCE_CRITERIA.md). Inspect built files and network traffic, play the sample with external access blocked, reload and verify reset, and check licence manifests. No private-library capture, external account requirement or Demo Town asset in the production payload.

## T18 - Testing, benchmarking and visual regression

**Status:** Accepted. **Context/requirements:** PRD §§19-21, 31-32 and the A/M acceptance gates. **Approach:** strict type-check, Vitest for independent generation/adapter/controller tests, Playwright against built entries for browser flows, storage/network audits and pinned visual comparisons. Include import rules AND emitted-file checks. Exact canonical descriptors test determinism; reviewed, fixed-environment screenshots and human street-level review test visual quality. Keep real-server, assistive-technology and integrated-GPU release evidence separate from mock/software-rendered CI. Store reviewed development baselines only; no production test tooling or telemetry.

**Alternatives/trade-offs:** node:test has fewer dependencies but requires separate TS/Vite alignment. Manual-only or screenshot-only evidence misses structural, accessibility and API failures. Vitest (MIT) and Playwright (Apache-2.0) are development dependencies. Browser snapshots are environment-sensitive, browser memory metrics incomplete; never infer VRAM or real hardware FPS from headless CI. No unchecked golden-image updates.

**References/validation:** [Vitest](https://vitest.dev/), [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots), [accessibility testing](https://playwright.dev/docs/accessibility-testing), [acceptance criteria](ACCEPTANCE_CRITERIA.md). P01-P06 record environments and pass/fail/blocked evidence. P04 reference profile: named integrated graphics, 1280 x 720 DPR 1, repeated cold/warm routes up to 20,000 representative buildings; record frame percentiles, active detail, estimated memory, eviction and interaction timings. Missing hardware or authorised server means blocked.

## T19 - Build, deployment and Jellyfin compatibility

**Status:** Accepted. Official administration layout: **validated on the named 12.4.0/Chromium P06 pairing only**; release/distribution clearance is open. **Context/requirements:** PRD §§2, 23-24, 31-32. Drop-in must be reversible, work under the configured base URL and preserve real official administration access. **Approach:** locked build, portable static archive, relative assets and entry/hash navigation without server rewrites. Production API prefix is distinct from asset root. Later Docker packaging includes the web files with the existing backend; no companion. First assemble the matching installed official web distribution intact under a distinct subdirectory of the released web tree. Link only for verified administrators; let the official client authenticate independently if needed. Never pass auth in an admin shortcut or read its storage. No backend changes or shared-app storage assumptions.

**Alternatives/trade-offs:** retaining stock asset paths with a separate official entry is a fallback candidate if nesting fails; risk of name collisions and navigation redirects. Reimplementation and extra admin servers are out of bounds. Local assembly reduces redistribution scope; a bundled official client retains its own package-specific GPL and third-party obligations, including applicable source and notices. The tested Debian copyright treats the resulting binaries as GPLv3 only; do not infer the terms for a binary solely from upstream package metadata. Do not recommend replacing a working client until matching admin access and rollback actually work. Keep a restorable web tree, check upgrades, preserve server data/configuration and document package-specific paths.

**References/validation:** [Jellyfin static mount](https://github.com/jellyfin/jellyfin/blob/v12.4/Jellyfin.Server/Startup.cs), [web configuration](https://jellyfin.org/docs/general/clients/web-config), [official web package](https://github.com/jellyfin/jellyfin-web/blob/v12.4/package.json). P06 tests root/prefix/proxy, clean and previously used browser profiles, correct asset MIME/content, login, real dashboard, non-admin denial, version pairing, rollback and update handling. No supported server/browser range established.

## T20 - AI-assisted development workflow

**Status:** Accepted. **Context/requirements:** PRD §§2, 6.10, 22, 24, 27. A small team must iterate on visual content and media integration without overlapping edits or unverifiable claims. **Approach:** one contract-scoped change per task; name the owning module, acceptance criteria, fixture, evidence and non-goals. Use branches or independent worktrees for parallel tasks; agree shared interface changes first. Include tests in an automated command. Review version changes, visual baselines, dependency licences, resource ownership and storage/network effects. Use synthetic inputs only with external tools. Human review is required for art direction and compatibility claims. No runtime AI, credentials, private media, or autonomous deployment.

**Alternatives/trade-offs:** one serial tree is adequate for one task, not parallel edits; a dedicated agent orchestration service adds maintenance without improving contracts. Small changes need more explicit interfaces but are easier to review, revert and test. Preserve failed/blocked evidence; no blanket baseline refresh.

**References/validation:** [Git worktrees](https://git-scm.com/docs/git-worktree), [project agent instructions](../AGENTS.md). Review task scope and test wiring and verify changed boundaries through T18 gates. The [P02 temporary-copy rehearsal](validation/P02-buildings/isolation.json) changed one Art Deco finish in 20 buildings with zero other differences across the 100 descriptors. It does not substitute for the human art review.
