# Jelly Town — Product Roadmap

Status: accepted milestone direction; not a schedule or claim of completed work. PRD §§27–29 and Decision 00 govern. Use ACCEPTANCE_CRITERIA.md for evidence gates. Do not implement future milestones merely because they appear here.

## Current scope baseline: 0.1 — The First Street

Movie-only polished vertical slice, not a broad feature prototype. The end-to-end experience is authentication → generated cinema street → first-person exploration → intentional preview → details → play/resume → fullscreen → return to exploration. No extra backend or prohibited storage.

| Priority | Deliverables |
|---|---|
| P0 | Static drop-in build; existing login; authorised movie retrieval, metadata/artwork; deterministic walkable cinema neighbourhood; distinctive representative architectural families; readable posters/titles; first-person controls; gaze preview and explicit interaction; contextual panel; play/resume/basic controls/fullscreen; playback reporting; coherent lighting; basic accessible non-3D media access; loading/errors and permission enforcement |
| P1 | Decorative environment, broader variation, improved placement stability, basic search/navigation, ambient sound, graphics presets, richer status and playback controls, public movie demo |
| P2 / defer | Day/night, Jellies, dialogue, weather, extra facilities, home interiors, transport, SyncPlay |

A representative small polished environment is preferred; larger movie libraries must still be reachable via progressive generation or media browsing. Four or five initial families were suggested, not a fixed acceptance count. Internal Jelly Workshop starts with building previews and variation evaluation. Administration preservation requires a validated packaging approach before recommending production replacement; it is not a mandate to implement admin screens.

### Suggested implementation sequencing (not an approved technical architecture)

1. Prove drop-in build, login, permissions and playback on a supported server.
2. Develop deterministic building families and Workshop fixtures; review street-level quality.
3. Integrate a walkable neighbourhood, controls, posters and contextual panel.
4. Connect playback, progress reporting and direct accessible browsing.
5. Validate reload determinism, storage restrictions, errors and representative hardware; polish before broadening scope.

## Subsequent milestones

| Version | Goal | Scope and gate |
|---|---|---|
| 0.2 — The Growing Town | Broader media world | TV, albums, books; districts and neighbourhoods; world streaming, map, fast travel, JellyPad, search, favourites/playlists, background audio and mini-player. Gate: supported media reachable directly and through world. |
| 0.3 — The Living Town | Atmosphere | Day/night, weather, seasons, ambient and interactive Jellies, RPG dialogue, public facilities, sounds and optional discovery activities. Gate: simulation never blocks media and adapts to load. |
| 0.4 — A Place Called Home | Automatic personalisation | Generated character/home, furniture and media shortcuts, data-derived achievements/collectibles/milestones, arrival and optional tutorial. Gate: no saved game state or first-visit tracking. |
| 0.5 — Movie Night | Social consumption | Supported Jellyfin SyncPlay, participants, join/leave, shared controls, locally rendered immersive cinemas, advanced playback and mode switching. Gate: verify compatibility; no live multiplayer world. |
| 1.0 — Welcome to Jelly Town | Mature everyday client | Ten architectural families, 20,000-building validation, transport, adaptive graphics, Eco Mode, comprehensive accessibility, JellyPad-only mode, supported desktop/mobile/tablet/TV browsers, cinematic onboarding, release archives/Docker/source documentation, public Demo Town and branding. Gate: long-term acceptance checklist and honest compatibility claims. |

## Cross-cutting release policy

Every milestone must comply with Decision 00, media permissions, local bundled resources and no runtime AI. Preserve direct media access and standard Jellyfin operation semantics. Validate playback/browser support and supported server versions incrementally. Do not claim 20,000-building support or timing targets until measured. Version numbers describe intended product increments, not dates. Reorder within milestones only when justified by dependencies; record material scope changes in DECISIONS.md and reconcile PRD.

## Explicitly not on roadmap

Persistent game state, browser application storage, Jellyfin custom preference storage, separate backend/database/plugin, live multiplayer movement/chat/emotes, saved home/character editing, runtime AI providers, runtime extension marketplace and full admin reimplementation. Build-time content packs and internal Workshop are allowed. MIT preference is subject to licence audit.
