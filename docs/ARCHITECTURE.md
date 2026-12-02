# Jelly Town technical architecture

**Phase 2 design, not a supported-build declaration.** [PRD §2](../PRD.md) (Decision 00) takes precedence. This document defines subsystem ownership and integration. The [decision log](TECHNICAL_DECISIONS.md) records T01-T20 and their alternatives. The [validation plan](VALIDATION_PLAN.md) identifies claims that require experiments.

## System context and invariants

One browser runs one account's Jelly Town client against one unmodified Jellyfin installation. Jellyfin authenticates users, authorises media and owns persistent media data. Jelly Town is static web content. It requires no Node process, companion, database, plugin, custom proxy, AI inference or external asset host. Development tools do not become production services.

1. No application persistence. No local/session storage, IndexedDB, Cache Storage, OPFS, application cookies, service-worker cache, saved file or equivalent for town state. No state encoded in Jellyfin preferences, playlists or metadata. The only local persistence exception is the minimum necessary to maintain an **explicitly remembered login**. Ordinary browser-managed HTTP caching is not a data store and must never be required for correctness.
2. Playback reporting, watched status, favourites, playlists and supported SyncPlay retain Jellyfin semantics. Only implement operations in the applicable milestone. No unrelated writes, shadow history or durable retry queue.
3. The direct path from login to movie selection and playback has no dependency on town generation, pointer lock or WebGL. Optional work yields to the player. No media action requires a walk, a quest or a functioning scene.
4. In a real-server session, only authorised media enters any view, map, recommendation or generated scene. Every asynchronous result belongs to that account session. Do not reuse data across account changes. Workshop and Demo Town use synthetic or licensed fixtures, not captures of private libraries.
5. Equal canonical inputs and rule versions reproduce equal descriptors. Arrival order, frame rate, temporary user settings, watched state and favourites do not choose geometry. Changes in library membership can move buildings; there is no saved placement history.
6. Bundle essential application assets locally. No mandatory CDN, telemetry, external account or network lookup of genres/palettes. Only the relevant Jellyfin installation supplies real media and artwork.

## Stack and dependency direction

Strict TypeScript, Vite static builds, React DOM and plain CSS. Type-check separately from transpilation. The official `@jellyfin/sdk` lives behind a narrow adapter. Three.js is an optional WebGL 2 import. Use native media elements and a lazy, locally bundled hls.js path where validated. Vitest and Playwright are development tools only. Pin exact versions after validating a compatible set, then lock the toolchain and dependencies.

```text
apps/client (composition and session ownership)
  +-- DOM browse/details/controls ---> media commands ---> player controller
  |                                      |                       |
  |                                      +---- media interfaces -+
  |                                                 |
  |                                          Jellyfin SDK adapter --> Jellyfin
  |
  +-- optional exploration <-- authorised catalogue projection
         |                         |
         |                    pure generation --> plan + building descriptors
         |                                               |
         +--> motion, gaze and picking <--- bounds        +--> Three.js view
                        |
                        +--> preview/select(media ID), never a mesh in the UI

apps/workshop --> synthetic fixtures --> same generation and rendering modules
future demo entry --> bundled demo adapter --> same media UI and optional world
```

The arrows for commands and data are not permission to import concrete adapters. Within one private package, `src/media/` owns app-facing data and operation contracts. `src/jellyfin/` implements them. `src/playback/` calls injected operations; it does not import the SDK, renderer or panel. `src/ui/` receives actions and snapshots. `src/generation/` needs neither browser nor GPU. `src/rendering/` materialises descriptions and owns render resources, not library access. App entries wire these modules; modules do not import entries. Do not re-export the renderer through a shared eager entry. See [development conventions](DEVELOPMENT.md).

## Principal interface contracts

These are design shapes, not SDK signatures or a requirement for a class per row.

| Boundary | Input | Output / lifetime |
| --- | --- | --- |
| Session and catalogue | Verified installation root, account context, page request, cancellation | Authorised item summaries with stable IDs; item details on demand. Account-scoped. |
| Catalogue to town | Projection of IDs, relevant metadata, artwork tag/colour input and bundled rule versions | Canonical lightweight plan: street graph, parcels and an ID-to-plot index. No credentials, media URLs or status-dependent geometry. |
| Parcel to building | Plot envelope, frontage, family inputs and versioned variation keys | Inspectable part transforms, anchors, material roles, bounds and simplified outline. Same contract in Workshop. |
| World view | Active descriptors, resolved local visual assets, camera and quality budget | Disposable scene resources; output intents such as preview/activate by ID. No session token in meshes or descriptors. |
| Media command to player | Authorised ID, requested play/resume and user gesture | Negotiated source, player snapshot and ordinary Jellyfin reports. The session outlives view changes, not account changes. |
| Future simulation | Session clock, active paths, allowed media actions and resource budget | Transient resident states, dialogue choices and ambience. No change to canonical streets or access rights. |

## Boot, state and failure handling

Boot the DOM shell first. Resolve the installation prefix, verify server identity, authenticate or validate an explicitly remembered login. Start paged catalogue retrieval; make available rows browsable immediately. Publish a consistent placement index, then schedule nearby detail. Do not block media availability on a complete index or artwork downloads. The primary exploration experience may start when ready. A user who declines or cannot initialise 3D never needs its chunk.

A session owner wires cancellable controllers and a session epoch (a generation number for outstanding work). React receives stable snapshots for changed media/player data and keeps ephemeral view state locally. Do not publish camera matrices on every animation frame. Player errors and renderer errors have separate recovery paths.

| State | Owner and disposal |
| --- | --- |
| Credentials, device binding | Adapter/auth boundary. RAM by default; opt-in login record only. Clear invalid auth and on logout. Do not store a profile or a separate preference flag. |
| Authorised catalogue, artwork handles, in-flight requests | Account session. Invalidate epoch before teardown, cancel operations, ignore late results and revoke handles. |
| Plan and descriptors | Account/plan revision. Retain only useful descriptions; reconstruct from canonical inputs. Never save seeds or placements. |
| Geometry, textures, frame callbacks, controls | Active world/region. Suspend or dispose independently of playback. Recover a lost context from descriptions if requested. |
| Media element, HLS loader, session reports | Playback controller. Stop/clean up on explicit stop, replacement or account change. Do not restart on a panel or fullscreen transition. |
| Preferences, focus, simulation clock, NPCs | Session/view. Start from accessible defaults and OS signals each launch. No first-visit detection. |

On logout, fence off the old session before accepting another, attempt final supported media/session operations using the old session only, then discard local auth and resources even on network failure. A 403 on an item is not a reason to retry with greater privileges. Remove denied material from every presentation. An unavailable server gets a connection/retry state, not an offline copy. Missing metadata falls back to a valid building; an empty library is a valid browse state. Invalid layout or broken rendering must not disable the directory.

## Runtime cost and future systems

A compact ID/catalogue/plot index scales with library size; expensive geometry, decoded posters, interactive proxies and DOM rows scale with the active window. Bound in-flight work as well as retained objects. The progressive scheduler prioritises user actions and visible entrances; suspend unnecessary drawing and generation in fullscreen. See [world generation](design/WORLD_GENERATION.md) and [rendering](design/RENDERING.md).

v0.1 delivers a movie street, production-quality direct play/resume flows, accessible non-3D browsing and the initial Workshop. Additional media types, districts, map and JellyPad build on the same IDs and commands. v0.3's low-rate region scheduler drives nearby ambient actors, weather and predefined dialogues. v0.4 homes and achievements project existing authorised Jellyfin data; there is no inventory. v0.5 SyncPlay adds supported group playback, not a networked world. The 20,000-building target, comprehensive device matrix and Eco/Balanced claims need measured evidence. Future modules need not exist in the initial tree.

## Deployment, trust and privacy

Build separate entry roots and outputs for client and internal Workshop. Only `dist/client/` supplies Jelly Town's production files. A future public demo has its own output and fictional/licensed content. Docker distribution means replacing web files in the existing backend image, not deploying another service. Never assume Vite's dev server or history fallback exists in production.

For example, a release mounted at `/family/web/` must load its chunks there and call the API under `/family/`. Relative asset paths alone do not resolve API URLs. Prefer entry/hash navigation that works on refresh without rewrite rules. [P06](validation/P06-deployment/RESULTS.md) exercised the matching official web client intact in a distinct subdirectory at both tested mounts. That is evidence for one pairing, not a general installation recommendation. Show a shortcut only to an authorised administrator and let the official client authenticate itself. Its active account may differ from the Jelly Town account. On shared devices, signing out of Jelly Town must not be presented as signing out of an independently authenticated official dashboard. Preserve a restorable original; do not recommend installation until routing, login, meaningful dashboard content, upgrade/rollback and licence obligations are verified.

Use trusted HTTPS for real credentials. Validate server-origin and prefix boundaries for authenticated destinations; a subdirectory is not a security origin. Treat titles, descriptions, filenames, API errors and remote URLs as untrusted input. Render text as text, use local assets/approved Jellyfin endpoints, redact auth and media URLs, and do not expose arbitrary HTML from metadata. A remembered bearer token is accessible to same-origin script; narrow its scope, do not share it with another client, and make memory-only login work. Do not embed secrets in builds, URLs for navigation, diagnostics, screenshots or test fixtures. Re-audit the actual SDK, player, asset and retained-client distribution; the project MIT licence does not cover all of them.

## Evidence and navigation

[Media integration](design/MEDIA_INTEGRATION.md) defines the account and playback flows. [Testing](TESTING.md) defines automation and evidence boundaries. [Validation plan](VALIDATION_PLAN.md) defines P01-P06 and release blockers. The design authorises no prototype execution and asserts no tested server, browser, frame rate or installation path.
