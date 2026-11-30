# Jelly Town — Product Decision Record

Status: consolidated accepted product decisions 00–19. PRD is authoritative; this record preserves rationale and rejected/superseded directions. No technical framework decisions are implied. Where earlier conversation differs, the final Decision 00 boundary prevails.

## Decision 00 — Stateless frontend (binding)

Accepted: static drop-in replacement for Jellyfin web directory, unmodified backend, no extra service/database/plugin, no application-specific persistence anywhere. Authentication/login state alone may persist locally. Ordinary browser-managed HTTP caching is allowed but never relied on for application state. In-memory state is allowed. Standard Jellyfin client operations (playback reporting, watched status, favourites, playlists, supported SyncPlay) retain normal semantics. Do not encode custom state in media records or preferences.

Evolution: a companion application was initially proposed; user instead required frontend-only. Local/IndexedDB persistence was then rejected, followed by all custom server-side persistence. User explicitly selected CLIENT boundary rather than strict read-only or playback-only. Deterministic reconstruction replaces saved worlds. Rationale: simplify deployment and maintenance while preserving existing media-client functionality.

## Accepted product decisions

| ID | Accepted final direction | Rationale / rejected or superseded direction |
|---|---|---|
| 01 | Cozy virtual world with integrated media consumption | More than a 3D skin, less than a full game; media first |
| 02 | Seamless organically expanding town, deterministically reconstructed | Avoid disconnected scenes; no saved world |
| 03 | Low-poly 3D + pixel-art UI + storybook atmosphere | Coherent, distinctive, readable visual style |
| 04 | First-person character-based navigation | Explicitly supersedes adaptive camera as default; map auxiliary |
| 05 | One building per supported top-level media item; procedural content influence and status | Episodes/tracks within parent; avoid repetitive poster boxes |
| 06 | Hybrid media panel and four playback modes; background audio where supported | Preserve efficient consumption and optional immersion |
| 07 | Hybrid organic/structured streets, semantic grouping, public facilities, gentle terrain, three travel methods | Stability best-effort, not saved placement; no town editor |
| 08 | Accelerated virtual time, simulated weather/seasons, ambient and interactive Jellies, sounds and events | No external weather or persistent simulation; no opening-hour restrictions |
| 09 | Generated character and furnished media-personalised home, start at home | Saved customisation/decorating superseded; no Memory Book; temporary appearance optional |
| 10 | Passive data-derived achievements, discovery, collectibles and milestones | No currency, grinding or persistent unlock records |
| 11 | Adaptive HUD, JellyPad, global search/direct play, supported cross-device interfaces | No full conventional client clone; no mandatory walking |
| 12 | Independent per-user world; standard Jellyfin SyncPlay; one server | Original shared live world, movement, chat/emotes, visits and full state sync superseded; backup/reset of saved worlds removed |
| 13 | Cinematic progressive generation, optional tutorial, generated home arrival | Original founding/new-resident ceremony and first-launch-only tracking superseded; optional station intro |
| 14 | Polished movie-only small vertical slice, internal Workshop, staged roadmap | Broad MVP rejected; multiplayer milestone revised to SyncPlay |
| 15 | Unified thematic architecture, ten families progressively, full relevant metadata, harmonised artwork colours, natural scale and moderate detail | Original persistent appearance becomes deterministic equivalence; optional runtime AI removed; development AI allowed |
| 16 | Modern pixel-art hybrid, wood/parchment, intentional gaze, adaptive panels, four playback modes, subtle reduced-motion transitions, RPG NPC dialogue | Dialogue settled in Decision 18; original player chat/emotes superseded |
| 17 | Integrated graphics, automatic/manual/adaptive quality, 20,000 target, streaming, playback priority, accessibility, Eco and JellyPad fallback | Targets not benchmarks; settings session-only |
| 18 | Static archive/Docker/source builds, official admin access, MIT preference, free/donations, build-time packs, internal Workshop, public demo | Companion app and runtime extensions rejected; admin packaging/licences need validation |
| 19 | Jelly House symbol + pixel wordmark, icon A, rounded Jellies, purple/green/parchment, slogan Your media. Your world., cozy all-ages, thematic names, Demo Town site | Final logo artwork not yet created; no official endorsement |

## Remaining validation and open technical decisions

- Supported Jellyfin/browser versions, streaming, progress reporting, book formats, background audio, immersive video and SyncPlay behaviour.
- Official web administration packaging/routing/authentication and third-party licence compatibility; MIT applies to independently authored code where compatible.
- Deterministic placement strategy, rendering architecture, framework/toolchain, API integration, resource budgets and test strategy remain for technical design.
- Performance targets and 20,000 buildings require measured evidence.
- Final logo assets and reference artwork not approved by this export; visual directions are accepted.

## Change discipline

For new decisions record date, status, context, accepted choice, alternatives, rationale, consequences and affected PRD sections. Do not treat rejected options as backlog. Any proposed departure from Decision 00 requires explicit user approval and PRD revision. No document here authorises an implementation that contradicts PRD.
