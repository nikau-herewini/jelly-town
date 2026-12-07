# Jelly Town

**Your media. Your world.**

Jelly Town is a planned cozy, game-inspired alternative web client for [Jellyfin](https://jellyfin.org/). It transforms your accessible media library into a procedurally generated, explorable low-poly town, where movies become cinemas, television series become studios, albums become record shops, and books become bookshops.

Jelly Town is an independent project and is not officially affiliated with or endorsed by Jellyfin.

## Project status

[Phase 4 foundation tracker](docs/FOUNDATION_REPORT.md): the static movie directory is the first integration checkpoint. It is not a released web replacement. [Build and test the media entry](docs/foundation/B-media/REPRODUCE.md) without touching a Jellyfin installation.

Product design is defined. The initial development milestone is **v0.1 — The First Street**, a polished movie-focused vertical slice. The features below describe the intended product, not verified functionality in a released build.

The first [technical validation experiment](docs/validation/P01-jellyfin/RESULTS.md) tested a restricted movie round trip against a disposable Jellyfin installation. Its diagnostic page is not a drop-in release. [P06](docs/validation/P06-deployment/RESULTS.md) tested replacing and restoring the web entry and opening the real official dashboard at two URL mounts. [P02's building gallery](docs/validation/P02-buildings/REVIEW.md) shows all 100 fixed cinemas with and without artwork. Its structural checks passed; the gallery was accepted for progression. [P03's street survey](docs/validation/P03-streets/REVIEW.md) shows how a synthetic authorised catalogue becomes a connected street and [how far films move](docs/validation/P03-streets/RESULTS.md) when that catalogue changes. The street survey was accepted at review. [P05](docs/validation/P05-interaction/RESULTS.md) then tested opening the cinema door or bypassing the street entirely: actual Direct and HLS playback continued after the renderer was lost. The [combined street and film panel](docs/validation/P05-interaction/REVIEW.md) was accepted at visual review; human keyboard-only and screen-reader use remain untested. No release archive is offered. See the [Phase 3 tracker](docs/VALIDATION_REPORT.md) for what has and has not been tested.

[P04's world benchmark](docs/validation/P04-world/RESULTS.md) indexed up to 20,000 synthetic films without mounting a cinema for every item. Its [arrival and far-stop views](docs/validation/P04-world/REVIEW.md) show the actual local detail. The [reference laptop run](docs/validation/P04-world/REPRODUCE.md#reference-laptop-procedure-still-required) is still required: the local software renderer is not evidence of a supported Eco frame rate.

## Product vision

- Explore a charming town from a first-person perspective.
- Discover distinctive media buildings inspired by metadata and original artwork.
- Browse and play media through contextual pixel-art-inspired panels.
- Use JellyPad for direct search, browsing, navigation and playback without walking through the town.
- Enjoy simulated weather, friendly Jelly residents and automatically personalised spaces as later milestones arrive.
- Participate in shared media playback through supported Jellyfin SyncPlay capabilities in a later release.

## Architecture principles

Jelly Town is a frontend-only, stateless drop-in replacement for Jellyfin's web directory.

- No additional production backend, database, companion service or Jellyfin plugin.
- No Jelly Town-specific persistent state anywhere, including browser storage and Jellyfin custom preferences. Only necessary login state may persist locally.
- Standard Jellyfin operations such as playback reporting, favourites, playlists and supported SyncPlay are permitted for their intended purposes.
- World generation is deterministic for equivalent inputs and generator versions; all application-specific runtime state is held in memory.
- No mandatory external services, runtime AI, analytics or advertising.
- Media access and playback take precedence over optional game-like features.

See [PRD.md](PRD.md), especially Decision 00 (Section 2), for the authoritative requirements.

## Roadmap

| Milestone | Focus |
| --- | --- |
| v0.1 — The First Street | Movie-only vertical slice, procedural cinemas, exploration and playback |
| v0.2 — The Growing Town | Additional media types, districts, JellyPad, search and fast travel |
| v0.3 — The Living Town | Weather, time, NPCs and environmental activity |
| v0.4 — A Place Called Home | Automatically personalised homes and media-derived achievements |
| v0.5 — Movie Night | Supported SyncPlay and immersive playback |
| v1.0 — Welcome to Jelly Town | Accessibility, scalability, browser support and polish |

See [the roadmap](docs/ROADMAP.md) for details. Milestones are not delivery commitments.

## Installation and development

The planned distribution methods are static release archives, Docker packaging with the existing Jellyfin backend, and source builds. Installation should preserve server configuration, accounts and media data, and allow restoration of the official web client. The validation candidate retains the matching official administration client. Compatibility beyond the tested pairing and permission to redistribute a combined archive are not established.

`npm run build:client` builds the media entry in `dist/client/`. It does not install anything or include the official client. There is no supported installation or compatibility matrix yet. Do not replace a working Jellyfin web directory without retaining a restorable copy.

## Project documentation

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Coding-agent instructions |
| [PRD.md](PRD.md) | Authoritative product requirements |
| [Design](docs/DESIGN.md) | World and experience design |
| [Building design](docs/design/BUILDING_DESIGN.md) | Procedural architecture guidelines |
| [UI design](docs/design/UI_DESIGN.md) | Interaction and interface guidelines |
| [Branding](docs/design/BRANDING.md) | Visual identity and naming |
| [Roadmap](docs/ROADMAP.md) | Milestones and priorities |
| [Decisions](docs/DECISIONS.md) | Product decisions and rationale |
| [Acceptance criteria](docs/ACCEPTANCE_CRITERIA.md) | Verification and quality requirements |

Jelly Workshop is an internal development tool for procedural content and visual evaluation, not a production dependency. A public Demo Town is planned using fictional or appropriately licensed content.

## Contributing

Contributions should respect Decision 00 and the current milestone. Architectural components, build-time content packs, accessibility, performance and documentation are welcome areas for future contributions. Ensure that contributed code and assets have compatible licences and appropriate attribution.

## Licence

Independently authored Jelly Town code is intended to be released under the [MIT License](LICENSE). Third-party code and assets, including any bundled official Jellyfin web client, retain their respective licences and obligations. Compatibility and attribution must be reviewed before distribution.

Jelly Town is intended to remain free and optionally donation-supported.
