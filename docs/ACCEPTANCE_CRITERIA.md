# Jelly Town — Acceptance Criteria

Status: product acceptance checklist, not evidence that any feature has shipped. Authority: PRD §§28, 31–32 and Decision 00. Apply the MVP gate to 0.1; apply later checks when their milestone is implemented. Test procedures below are suggested evidence methods, not prescribed frameworks.

## A. Mandatory architecture gate — every release

| ID | Pass condition | Suggested evidence |
|---|---|---|
| A01 | Static web build runs on an unmodified supported Jellyfin backend; no additional runtime, database, plugin or companion service | Clean installation and process/network inspection |
| A02 | No application-managed persistent/session browser storage except necessary authentication state | Inspect storage and code paths before/after navigation, settings changes, playback and reload; include cookies, IndexedDB, local/session storage, Cache Storage, OPFS and service worker caches |
| A03 | No Jelly Town-specific state written through Jellyfin or external services | Inspect API requests and server-side effects; no custom preferences or encoded game state |
| A04 | Ordinary Jellyfin playback progress, watched status, favourites, playlists and supported SyncPlay retain intended semantics | Compare supported operations against Jellyfin data; test only features in current milestone |
| A05 | Required assets bundled, no runtime AI, mandatory external service, telemetry or external account | Block external internet while local Jellyfin is reachable; inspect requests |
| A06 | Reload discards temporary world/UI preferences and reconstructs world without saved records | Change session settings, reload, compare defaults and generation inputs |
| A07 | Only authorised media is exposed in buildings, artwork, search, maps, recommendations and home | Use accounts with different library permissions; logout/account change must not expose previous user's in-memory data |

Normal browser-managed HTTP caching is permitted; do not fail A02 for ordinary resource caching alone. Do not treat supported Jellyfin media writes as violations of statelessness.

## B. MVP gate — 0.1 The First Street

| ID | Pass condition | Suggested evidence |
|---|---|---|
| M01 | Authenticate using existing Jellyfin account and retrieve accessible movie metadata/artwork | Real supported server with representative movie library |
| M02 | Generate coherent walkable cinema street; one distinctive building per represented movie; other accessible movies remain reachable via browsing/progressive generation | Inspect several street views and navigate to representative titles |
| M03 | Representative architectural families show varied silhouettes, compatible components, natural scale and harmonised palettes | Workshop variation gallery and eye-level screenshots; use design/BUILDING_DESIGN.md rubric |
| M04 | Titles, original posters and interaction entrances are recognisable; missing artwork gets placeholder | Test long titles, different aspect ratios, missing metadata and artwork |
| M05 | First-person movement/look is responsive; buildings and paths do not overlap or block access | Walk representative routes and approach entrances |
| M06 | Intentional nearby gaze produces small preview; walking past does not open full panel; explicit action opens details and releases camera input | Exercise exploration/preview/details transitions and close/back |
| M07 | Play and resume real movie, pause/seek/volume/stop where supported, fullscreen and return to exploration | Exercise supported media and confirm progress reporting in Jellyfin |
| M08 | Direct accessible browsing/consumption is available without walking or rendering 3D | Complete movie selection and playback through fallback interface |
| M09 | Equivalent generation inputs and generator version reproduce equivalent building identity/layout | Compare generated outputs on reload with unchanged inputs; test ordering independence |
| M10 | Slow network, empty library, missing metadata, expired login and playback failure give clear recovery or usable alternative | Inject representative failure cases |
| M11 | Low-poly storybook scene and pixel-inspired readable panel feel coherent | Visual review against DESIGN.md and design/UI_DESIGN.md; no claim of automated aesthetic certification |
| M12 | All A-series constraints pass | Record evidence alongside MVP results |

P1/P2 features in ROADMAP.md are not blockers for 0.1 unless explicitly promoted. Full 20,000-building benchmark and all four playback modes are long-term gates, not MVP requirements.

## C. Subsequent feature gates

| Milestone | Pass conditions |
|---|---|
| 0.2 | Supported TV series, albums and books map to top-level buildings; subordinate content stays inside parent interfaces; map/search/fast travel and direct consumption work; progressive generation and streaming preserve continuity; supported favourites/playlists, music and mini-player function |
| 0.3 | Day/night/weather/seasons, ambient and interactive Jellies, predefined dialogue, transport scenery and sound operate independently in memory; no environmental condition or NPC blocks access; activity reduces under load |
| 0.4 | Home and character derive from existing user data; furniture shortcuts work; achievements/collectibles/milestones derive from available media data; optional tutorial and arrival do not require completion tracking; no saved customisation |
| 0.5 | Supported SyncPlay create/join/leave, participant list and shared controls validated against target servers; local immersive playback does not imply synchronised avatars; supported mode switches preserve playback position |
| 1.0 | Ten families, responsive supported browsers, transport, comprehensive accessibility, adaptive graphics/Eco, JellyPad-only mode, documented packaging and official admin access, Demo Town, branding and performance validation complete |

## D. Long-term quality and performance checks

- [ ] Test ordinary integrated-graphics hardware, representative desktop and supported mobile/tablet/TV browsers; document actual devices, browsers, server version, library size and graphics settings.
- [ ] Validate 20,000 top-level media buildings with progressive generation, reachable titles, bounded active detail and usable search; do not claim success based only on empty placeholders or total item count.
- [ ] Verify equivalent generation inputs reproduce equivalent results; library changes minimise relocation where practical; favourites/progress do not alter geometry. Absolute stability across arbitrary library changes is not required.
- [ ] Verify playback priority, reduced rendering in fullscreen, session-scoped manual/automatic/adaptive presets and Eco Mode.
- [ ] Verify keyboard-only navigation, visible focus, readable text, colour-independent statuses, subtitles/audio controls where supported, motion settings, reduced-motion alternatives and accessible non-3D interface. WCAG 2.2 AA is a target for applicable conventional UI; assess before claiming conformance.
- [ ] Validate supported background audio, book formats/progress, immersive video and mode switching; document unsupported cases and preserve basic consumption.

### Initial UX performance targets (not measured guarantees)

| Scenario | Target |
|---|---|
| Returning authenticated user reaches home | ~5 s under favourable conditions |
| First meaningful interaction after authentication | ~30 s |
| Cached media panel | <200 ms |
| Search over available in-memory data | <300 ms |
| Fast travel to prepared destination | ~2 s |
| Playback startup | ~3 s under favourable conditions |
| Adjacent district traversal | No explicit loading screen |
| Eco / Balanced rendering | ~30 / ~60 FPS where supported |

Record test conditions, measured values and deviations. These targets require benchmarking; server/network/transcoding can affect playback and startup. Do not fabricate pass results.

## E. Distribution and privacy gate

- [ ] Static archive, Docker packaging with existing backend and source builds documented; installation/reversal preserve library, accounts and media history.
- [ ] Validate supported Jellyfin versions, URL prefixes/reverse proxy and upgrade behaviour.
- [ ] Preserve official administration access using validated compatible client packaging; avoid reimplementing admin. Official client's own storage behaviour is separate from Jelly Town's constraints.
- [ ] Audit third-party code/assets/licences before release; MIT applies to independently authored compatible code, not automatically to bundled official-client code.
- [ ] Demo Town is stateless with fictional/licensed data and sample content; no private libraries or persistent accounts.
- [ ] No ads, mandatory telemetry, paid feature restrictions or required external assets.

## Evidence record template

For each applicable criterion record: ID, milestone, build/version, environment, fixture or library size, steps, expected result, observed result, status (pass/fail/blocked/not applicable), supporting logs/screenshots and follow-up. A blocked compatibility test must be recorded as blocked, not passed. Escalate conflicts with Decision 00 rather than adding prohibited storage or backend functionality.
