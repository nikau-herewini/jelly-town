# Jelly Town — Experience and World Design

Status: agreed product direction; companion to `../PRD.md` in the repository root. PRD Decision 00 overrides this document. Detailed building, interface and identity rules live in `design/BUILDING_DESIGN.md`, `design/UI_DESIGN.md` and `design/BRANDING.md`. Release scope is defined in `ROADMAP.md`.

## Experience promise

Your media. Your world. The library is rendered as a cozy game world, not a game that happens to contain media. Exploration is pleasurable but optional. A user who knows what to watch should be able to reach playback without walking, completing a quest or waiting for the world to finish generating.

## Visual direction

- Stylised, moderately detailed low-poly 3D; warm storybook atmosphere; handcrafted-looking compositions; modern pixel-art interface.
- Prioritise silhouettes, readable entrances, coherent proportions and original media artwork over geometric complexity. Avoid featureless boxes, photorealism, noisy ornamentation and uniform streets.
- Natural materials, warm window light, flower boxes, benches, lamps, signs, gardens and small animated details establish a human-scale (Jelly-scale) streetscape.
- Evaluate the world from first-person eye level, not only aerial or isolated asset views. At street level, posters, entrances, crossings and landmarks should be legible.
- Different architectural families may coexist; shared scale, material treatment and harmonious colours make them feel part of one settlement.

## Spatial experience

| Element | Design intent |
|---|---|
| Central hub | Recognisable orientation point with Jelly Square, Town Hall, station and park |
| Districts | Cinema, Television, Melody and Literary districts, generated only for accessible categories |
| Neighbourhoods | Related media grouped by genre, franchise, collection, artist or author where meaningful |
| Residential area | Automatically furnished personal home and pleasant surroundings |
| Landscape | Gentle hills, rivers, bridges, gardens and scenic viewpoints; no unnecessary barriers |
| Streets | Organic major roads with structured local blocks; coherent pedestrian routes |
| Growth | Extend streets and districts or fill suitable plots; minimise disruption to existing geography |

Every top-level media building faces a reachable path. Public facilities support orientation, discovery or atmosphere. Do not place a title behind inaccessible terrain, locked gates or mandatory travel. Large collections should feel like an expanding settlement, not an endless grid of identical assets.

## Navigation and interaction

First-person character-based movement is the primary experience. Walking, optional public transport and instant travel coexist; maps are auxiliary, not an alternative default camera. Provide clear landmarks, optional route guidance, search-to-destination and return-home actions. Keep movement comfortable: no default head bob, blur or decorative shake. A user can bypass the world via JellyPad-only mode.

A nearby intentional gaze reveals a small preview; explicit interaction opens details. Passive walking must not summon full panels. Playback is always the priority. See UI design for the state sequence and controls.

## Living town

The active client independently simulates accelerated day/night, weather, seasons, ambient residents, transportation, wildlife, vegetation, water and lighting. These systems add atmosphere, never restrict media access. No real-world weather service, opening-hours gate or background simulation while closed is needed. Reduce activity under performance pressure; duck environmental sound during media playback.

Jellies are soft rounded creatures with friendly expressions, pastel colours, gentle bounce and role-specific accessories. Ambient residents bring streets to life; interactive residents provide useful, concise RPG-style predefined dialogue. Mayor Jelly offers an optional tutorial; Cinema Jelly, Professor Jelly, DJ Jelly and Conductor Jelly are illustrative roles. No runtime AI or saved relationship state.

## Personal and social experience

My Home is the long-term default arrival point and a spatial representation of the user's existing media data: favourite posters, continue-watching television, record player, bookshelf, mailbox of recent arrivals and media-derived decorations. The home is automatically furnished, never saved or manually constructed. Default character identity is derived from existing user information; any optional manual changes are session-only.

Achievements, collectibles and milestones are calculated from available Jellyfin data. They may change with that data; do not promise permanent unlocks. Optional discovery activities use temporary state. No currency, grinding, combat, daily rewards, Memory Book or mandatory quests.

Watch parties may use supported Jellyfin SyncPlay. A local cinema scene can accompany shared playback but must not imply a shared live world, avatars or synchronised movement.

## Arrival and recovery

A short skippable cinematic and progressive generation introduce the town. Returning authenticated users should not endure repeated long introductions. First-ever visit detection and saved tutorial completion are unavailable; Mayor Jelly is accessible on demand. Optional station arrival is illustrative, not a required first-launch record. Loading, missing artwork and unsupported rendering must have usable alternatives.

## Review rubric

Review individual buildings, streets and the full navigation/playback flow. Ask whether the scene looks coherent at eye level, the media identity is clear, controls are discoverable, exploration is comfortable and playback is accessible without travel. Review both normal and reduced graphics quality. The same generation inputs must reproduce the same world; changes in metadata or library membership may change it. No game-specific persistence is permitted.
