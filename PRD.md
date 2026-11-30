# Jelly Town — Product Requirements Document

**Project name:** Jelly Town  
**Repository name:** `jelly-town`  
**Document version:** 1.0  
**Document status:** Consolidated product specification  
**Product category:** Game-inspired alternative Jellyfin web client  
**Project licence:** MIT, subject to third-party licence compatibility  
**Slogan:** Your media. Your world.

---

# 1. Product Overview

## 1.1. Product vision

Jelly Town transforms a user's Jellyfin media library into a cozy, immersive, procedurally generated virtual town.

Rather than browsing media through conventional grids of posters and lists of titles, users explore a charming three-dimensional world in which every supported media item is represented by a distinctive building.

Movies become cinemas. Television series become television studios. Music albums become record shops. Books become bookshops.

Users can walk through neighbourhoods, discover media, interact with friendly residents, visit public facilities, return to their personalised homes and consume media directly within the virtual environment.

Jelly Town combines the atmosphere of a cozy exploration game with the practical functionality of a modern media client.

## 1.2. Product philosophy

Jelly Town is not a game with a media library.

It is a media library rendered as a game world.

The virtual environment exists to make media discovery, navigation and consumption more enjoyable without introducing unnecessary obstacles.

Users must always be able to access and consume their media efficiently, regardless of whether they wish to explore the town.

## 1.3. Product goals

- Transform conventional media browsing into an enjoyable spatial experience.
- Give every supported media item a distinctive visual identity.
- Create a coherent, charming and organically expandable virtual town.
- Make media discovery feel natural and rewarding.
- Provide reliable and convenient media playback.
- Support both immersive exploration and efficient traditional browsing.
- Deliver a recognisable visual identity through low-poly environments and pixel-art interfaces.
- Remain suitable for ordinary consumer hardware.
- Preserve Jellyfin's self-hosted, privacy-focused philosophy.
- Require no additional backend infrastructure.

## 1.4. Target audience

- Existing Jellyfin users.
- Self-hosting enthusiasts.
- Media collectors with small or extensive libraries.
- Players who enjoy cozy exploration games.
- Users interested in alternative media browsing experiences.
- Families and households sharing a Jellyfin server.
- Users who appreciate personalised digital environments.

## 1.5. Core experience

A representative user experience is:

1. Open Jelly Town and authenticate using an existing Jellyfin account.
2. Arrive at an automatically personalised home.
3. Step outside into a charming virtual town.
4. Explore streets and discover media buildings.
5. Recognise a movie through its architecture, title and poster.
6. Approach and interact with the cinema.
7. Open a contextual media panel.
8. Start or resume playback.
9. Continue watching within the town or switch to fullscreen.
10. Return to exploration whenever desired.

Users who already know what they want to consume may bypass exploration entirely through the JellyPad.

---

# 2. Fundamental Architectural Constraints

## 2.1. Decision 00

The requirements in this section are binding and take precedence over every other requirement in this document.

Any feature that cannot operate within these constraints must be redesigned, reduced in scope or removed.

## 2.2. Application model

Jelly Town must be:

- Frontend-only.
- Stateless between application sessions.
- Distributed as a static web application.
- A drop-in replacement for Jellyfin's existing web directory.
- Compatible with an unmodified Jellyfin backend.
- Entirely functional without additional server infrastructure.

All Jelly Town-specific computation must execute within the client application.

This includes procedural generation, 3D rendering, navigation, environmental simulation, NPC behaviour, media presentation and user interface interactions.

## 2.3. Prohibited infrastructure

Jelly Town must not require:

- A dedicated backend service.
- An additional database.
- A Jellyfin server plugin.
- A companion application server.
- A companion container.
- A custom production server runtime.
- A multiplayer game server.
- A mandatory cloud service.
- A runtime AI inference service.
- An external authentication provider.

The existing Jellyfin server must remain unmodified.

## 2.4. Persistence policy

Jelly Town must not persist application-specific state in any form.

Prohibited persistence mechanisms include:

- Local Storage.
- Session Storage.
- IndexedDB.
- Cache Storage API.
- Origin Private File System.
- Persistent service worker caches.
- Application-managed persistent caches.
- Cookies containing application preferences or game state.
- Jellyfin custom preferences.
- Custom server-side storage.
- External databases.
- External cloud storage.
- Saved game files.
- Hidden application state encoded into Jellyfin metadata, playlists or other unrelated records.

The sole exception is information necessary to maintain user authentication and login state.

Ordinary browser-managed HTTP resource caching is permitted, provided it is not used as a mechanism for application-state persistence.

All Jelly Town-specific runtime information must exist exclusively in memory.

Closing or reloading the application must discard its temporary state.

## 2.5. Standard Jellyfin operations

Although Jelly Town itself is stateless, it may perform ordinary Jellyfin client operations.

Permitted operations include:

- User authentication.
- Media browsing.
- Media searching.
- Metadata retrieval.
- Artwork retrieval.
- Media streaming.
- Transcoding requests.
- Playback progress reporting.
- Watched and unwatched status management.
- Favourite management.
- Standard playlist management.
- Supported Jellyfin SyncPlay operations.

These operations may modify Jellyfin's existing media-related state when necessary for their intended purposes.

They must never be repurposed to persist Jelly Town-specific information.

Jellyfin remains the authoritative source for all persistent media and user data.

## 2.6. World reconstruction

The virtual town must be reconstructed from:

- The current accessible Jellyfin media library.
- Existing Jellyfin user information.
- Stable identifiers.
- Available media metadata.
- Existing media-related user data.
- Bundled procedural generation rules.
- Bundled visual and audio assets.
- Temporary runtime state.

Equivalent generation inputs and generation-rule versions must produce equivalent results.

The application must not require a previously saved world.

## 2.7. Runtime independence

All essential application resources must be bundled with the distributed application.

Jelly Town must remain functional without external internet connectivity when the Jellyfin server, required metadata and media are locally available.

The application must not require runtime AI generation, external asset providers or external services.

---

# 3. World Structure

## 3.1. Overall world concept

The entire accessible Jellyfin media library must be represented as a continuous virtual town.

The town should feel like a real, organically developed settlement rather than a collection of disconnected media menus.

It must contain:

- A central hub.
- Media districts.
- Thematic neighbourhoods.
- Residential areas.
- Public facilities.
- Natural environments.
- Pedestrian routes.
- Transportation infrastructure.

The town must support expansion as the media library grows.

## 3.2. Central hub

The central hub serves as the geographic and conceptual heart of Jelly Town.

It should provide convenient access to major districts and public facilities.

Potential central hub features include:

- Jelly Square.
- Town Hall.
- Information centre.
- Central railway station.
- Central park.
- Directional signs.
- Public gathering spaces.
- Prominent landmarks.

The central hub should provide users with a recognisable point of orientation.

## 3.3. Media districts

The town must be organised into major districts according to media type.

| Media type        | District            | Primary building type        |
| ----------------- | ------------------- | ---------------------------- |
| Movies            | Cinema District     | Cinema                       |
| Television series | Television District | Television studio            |
| Music albums      | Melody District     | Record shop                  |
| Books             | Literary District   | Bookshop or library building |

Districts should have distinct architectural identities while remaining visually connected to the rest of the town.

Only districts relevant to the accessible media library need to be generated.

## 3.4. Neighbourhoods

Within each district, media buildings should be grouped into meaningful neighbourhoods.

Grouping may consider:

- Genres.
- Collections.
- Franchises.
- Artists.
- Authors.
- Related media.
- Historical periods.
- Other relevant metadata.

For example, the Cinema District may contain science-fiction, fantasy, classic cinema and animation neighbourhoods.

The Melody District may contain neighbourhoods organised around musical genres or artists.

Neighbourhoods should facilitate discovery without preventing access to media that does not fit neatly into a category.

## 3.5. Organic expansion

As new media becomes available, the town should automatically accommodate additional buildings.

Expansion may involve:

- Extending existing streets.
- Filling available plots.
- Adding neighbourhoods.
- Creating suburban areas.
- Extending transportation routes.
- Adding public facilities where appropriate.

The town must not require manual construction or town planning.

## 3.6. Geographic consistency

Town generation must prioritise geographic stability.

Users should be able to develop familiarity with locations, streets and landmarks.

Adding or removing media should cause as little unnecessary geographic disruption as possible.

However, because no placement history is persisted, absolute location stability across arbitrary library changes cannot be guaranteed.

Changes to generation rules, available media or relevant metadata may legitimately alter the reconstructed town.

---

# 4. Terrain and Town Planning

## 4.1. Natural terrain

The town should be situated within a gently varied natural landscape.

Environmental features may include:

- Rolling hills.
- Grassy fields.
- Rivers.
- Small lakes.
- Bridges.
- Forested areas.
- Gardens.
- Natural boundaries.
- Scenic viewpoints.

Terrain should enrich exploration without making media buildings difficult to reach.

Extreme terrain and unnecessary navigation obstacles should be avoided.

## 4.2. Street layout

The town must use a hybrid street-planning approach.

Major roads should follow an organic layout influenced by terrain and district relationships.

Individual neighbourhoods may use more structured street layouts where appropriate.

The street network should provide:

- Clear connections between districts.
- Accessible pedestrian paths.
- Recognisable intersections.
- Natural gathering spaces.
- Convenient routes to media buildings.
- Logical connections to transportation facilities.

The town should avoid appearing as an endless repetitive rectangular grid.

## 4.3. Building placement

Every media building should face an accessible street, plaza or pedestrian path.

Building entrances and primary media artwork must be discoverable from normal exploration routes.

Buildings must not:

- Overlap other buildings.
- Obstruct essential pedestrian routes.
- Block public transportation routes.
- Be placed in inaccessible terrain.
- Require puzzle-solving or gameplay progression to access.

## 4.4. Public facilities

The town should contain non-media facilities that improve its atmosphere and usability.

Potential facilities include:

| Facility           | Purpose                                   |
| ------------------ | ----------------------------------------- |
| Town Hall          | Information, town statistics and guidance |
| Central station    | Travel between districts                  |
| Information centre | Search and navigation assistance          |
| Parks              | Relaxation and environmental variety      |
| Outdoor cinema     | Scenic media consumption                  |
| Public plazas      | Landmarks and gathering spaces            |
| Community gardens  | Environmental decoration                  |
| Personal home      | Personalised media access                 |

Public facilities must complement the media library rather than distract from it.

## 4.5. Town map

Users must be able to access a map of the town.

The map should show:

- Current player location.
- District boundaries.
- Streets and paths.
- Media buildings.
- Public facilities.
- Transportation stations.
- Selected destinations.
- Search results.
- Navigation routes.

Map information must be derived from the current generated world.

---

# 5. Art Direction

## 5.1. Overall visual identity

Jelly Town must combine:

- Stylised low-poly 3D environments.
- Modern pixel-art-inspired interfaces.
- Cozy storybook atmosphere.
- Warm environmental lighting.
- Friendly and expressive characters.
- Carefully harmonised colours.
- Distinctive architectural silhouettes.

The world should feel handcrafted even though it is procedurally generated.

## 5.2. Visual characteristics

The environment should favour:

- Clean geometric shapes.
- Moderately detailed architecture.
- Soft and warm lighting.
- Attractive environmental compositions.
- Readable silhouettes.
- Stylised natural materials.
- Carefully placed vegetation.
- Subtle animation.
- Charming architectural details.

The visual style should avoid both excessively simplistic geometry and unnecessary photorealistic complexity.

## 5.3. Environmental atmosphere

The world should communicate a sense of calm, warmth and discovery.

Potential visual details include:

- Flower boxes.
- Decorative street lamps.
- Wooden benches.
- Hanging signs.
- Window lights.
- Small gardens.
- Decorative fences.
- Seasonal vegetation.
- Birds and butterflies.
- Gently animated environmental objects.

Environmental decorations should enhance the town without creating visual clutter.

## 5.4. Media artwork

Original Jellyfin media artwork must remain visually prominent.

The application must preserve the identity and proportions of available posters, album covers and book covers.

Media artwork should not be replaced with generic AI-generated alternatives.

Buildings with missing artwork should receive attractive, consistent placeholder designs.

---

# 6. Procedural Architectural Design System

## 6.1. Architectural philosophy

Jelly Town must use a unified visual style with multiple thematic architectural families.

Every building should satisfy three principles:

- Uniqueness: individual media items should have distinctive buildings.
- Coherence: buildings should belong to the same visual universe.
- Meaningfulness: architectural appearance should reflect available media information.

Buildings must not consist merely of identical rectangular structures with different posters.

## 6.2. Architectural families

The following ten architectural families constitute the planned catalogue.

| Family            | Characteristics                                              |
| ----------------- | ------------------------------------------------------------ |
| Art Deco          | Geometric façades, classic cinemas, illuminated marquees     |
| Futuristic        | Curved structures, metallic materials, technological details |
| Medieval fantasy  | Stonework, towers, timber framing, steep roofs               |
| Gothic            | Pointed windows, dramatic roofs, mysterious details          |
| East Asian        | Regional rooflines, wooden structures and lanterns           |
| Retro American    | Rounded corners, nostalgic storefronts, colourful signage    |
| Contemporary      | Clean lines, modern façades, large windows                   |
| Storybook cottage | Warm materials, gardens and charming irregularity            |
| Industrial        | Brickwork, exposed structural details, warehouse forms       |
| Whimsical         | Playful shapes and imaginative architectural elements        |

Architectural families should be implemented progressively.

The initial movie-focused release may use a smaller representative selection.

Additional regional and historical variations may be introduced within the existing design system.

## 6.3. Architectural components

Buildings should be composed from compatible architectural elements.

These may include:

- Foundations.
- Building footprints.
- Main structural volumes.
- Extensions.
- Towers.
- Roofs.
- Doors.
- Windows.
- Storefronts.
- Awnings.
- Poster frames.
- Marquees.
- Signs.
- Exterior lighting.
- Architectural ornaments.
- Gardens.
- Environmental decorations.

Components must follow coherent architectural rules.

Procedural variation must not produce visibly incompatible or structurally implausible combinations.

## 6.4. Metadata influence

Building generation should use the fullest relevant metadata available from Jellyfin.

| Metadata            | Architectural influence            |
| ------------------- | ---------------------------------- |
| Media type          | Basic building function            |
| Primary genre       | Architectural family               |
| Secondary genres    | Supporting architectural features  |
| Artwork             | Colour palette                     |
| Release year        | Period-inspired details            |
| Production country  | Appropriate regional influences    |
| Collections         | Shared visual motifs               |
| Artists and authors | Thematic grouping and details      |
| Media identifier    | Deterministic individual variation |

Missing metadata must not prevent generation.

A suitable generic architectural variation must be available as a fallback.

## 6.5. Genre-inspired architecture

Representative mappings include:

| Genre           | Architectural direction                     |
| --------------- | ------------------------------------------- |
| Science fiction | Futuristic                                  |
| Fantasy         | Medieval fantasy or whimsical               |
| Horror          | Gothic                                      |
| Romance         | Storybook cottage or romantic Art Deco      |
| Action          | Industrial or contemporary                  |
| Comedy          | Retro American or whimsical                 |
| Animation       | Whimsical or storybook                      |
| Historical      | Period-inspired variations                  |
| Documentary     | Contemporary or restrained classical motifs |
| Crime           | Art Deco or industrial                      |
| Western         | Rustic and frontier-inspired variations     |
| Adventure       | Fantasy, rustic or industrial               |

These mappings are creative guidelines rather than rigid one-to-one rules.

Different media items within the same genre should still generate substantially different buildings.

## 6.6. Artwork-inspired colours

Building colours should be influenced by available media artwork.

Extracted or interpreted artwork colours must be harmonised with Jelly Town's overall visual palette.

The generator should avoid:

- Excessively saturated colours.
- Unreadably dark façades.
- Unpleasant colour combinations.
- Visually incompatible materials.
- Colours that make signs or entrances difficult to identify.

Artwork should influence architectural character without overwhelming the town's visual coherence.

## 6.7. Building scale

Buildings should vary naturally in size according to architectural style.

Variation may include:

- Width.
- Height.
- Depth.
- Number of floors.
- Roof height.
- Building extensions.
- Surrounding plot size.

Building scale must not depend directly on temporary user preferences or changing playback progress.

Public facilities and major collection landmarks may have larger architectural footprints.

## 6.8. Building identification

Every media building must provide:

- A clearly visible primary poster or cover.
- A readable media title.
- A recognisable entrance or interaction point.
- Appropriate architectural signage.
- Subtle media-status indicators where available.
- Sufficient visibility during daytime and nighttime.

Long titles should be handled gracefully.

Full media titles must remain available through contextual previews and media panels.

## 6.9. Deterministic building generation

Building identity must be based on stable media identifiers and relevant generation inputs.

Equivalent inputs and generation-rule versions must reproduce equivalent architecture.

Changes to playback progress, watched status or favourites must not alter a building's fundamental geometry.

Changes to artwork, relevant metadata or generation rules may affect its appearance.

Generated buildings must not require saved descriptions, generated files or persistent placement records.

## 6.10. AI-assisted development

AI may assist with the development of:

- Architectural generation rules.
- Procedural components.
- Static 3D assets.
- Materials.
- Textures.
- Decorative objects.
- Genre-to-architecture mappings.
- Visual quality evaluation.

AI-generated resources may be bundled into the static application.

Runtime AI generation is outside the committed product scope.

---

# 7. Media Representation

## 7.1. One media item, one building

Each supported top-level media item must have its own distinctive building.

| Media type        | Representation                           |
| ----------------- | ---------------------------------------- |
| Movie             | Individual cinema                        |
| Television series | Individual television studio             |
| Music album       | Individual record shop                   |
| Book              | Individual bookshop or literary building |

Subordinate content should be presented within its parent building's interface.

Examples include:

- Television seasons and episodes.
- Music album tracks.
- Movie extras.
- Book chapters, where supported.

Individual episodes and tracks do not require separate buildings.

## 7.2. Media status

Buildings should communicate relevant existing Jellyfin media information through subtle visual indicators.

Possible statuses include:

- Recently added.
- Unwatched.
- In progress.
- Completed.
- Favourite.
- Currently playing.

Status indicators should be visually consistent and understandable without relying solely on colour.

Media status must not restrict access.

## 7.3. Media discovery

Related media should be discoverable through both geographic proximity and interface-based recommendations.

Discovery mechanisms may include:

- Thematic neighbourhoods.
- Nearby related buildings.
- Collection landmarks.
- NPC recommendations.
- Search results.
- Recently added media.
- Existing Jellyfin favourites.
- Available media-consumption history.

Recommendations must use accessible Jellyfin data and deterministic or rule-based logic.

No external recommendation service is required.

---

# 8. Player Navigation

## 8.1. Camera perspective

The primary world experience must use first-person, character-based navigation.

Users should experience the town from the perspective of a Jelly resident walking through its streets.

A top-down or aerial map may be provided for navigation.

The map is an auxiliary interface, not the primary exploration perspective.

## 8.2. Movement

Users should be able to:

- Walk freely through the town.
- Look around naturally.
- Approach buildings.
- Follow pedestrian routes.
- Enter supported interiors.
- Interact with residents.
- Visit public facilities.
- Travel between districts.

Movement should feel smooth, responsive and comfortable.

## 8.3. Navigation methods

Jelly Town should support three complementary travel methods.

### Walking

Users may explore the town directly through first-person movement.

### Public transportation

Users may travel through the town using available transportation facilities.

Transportation may include trains, trams, buses or other appropriate vehicles.

Transportation should contribute to the town's atmosphere while remaining optional.

### Instant travel

Users may instantly travel to selected destinations.

Instant travel must be available through:

- The town map.
- Global search.
- Media information panels.
- JellyPad.
- Personal home shortcuts.
- Relevant NPC interactions.

Users must never be forced to walk long distances merely to access media.

## 8.4. Navigation assistance

The application should provide:

- Optional minimap.
- Full town map.
- Directional signs.
- Destination markers.
- Route guidance.
- Search-to-destination navigation.
- Return-home action.

Navigation assistance should be available without creating excessive visual clutter.

---

# 9. Media Interaction

## 9.1. Interaction philosophy

Media interaction should feel natural within the three-dimensional world.

The interface should appear progressively as the user demonstrates interest in a building.

Merely walking past media buildings must not produce intrusive pop-ups.

## 9.2. Interaction states

### State 1 — Exploration

The user freely explores the world.

Only essential navigation information is visible.

### State 2 — Contextual preview

A preview appears when the user intentionally looks towards a nearby interactable media building for a brief moment.

The preview may show:

- Media title.
- Artwork.
- Release year.
- Media status.
- Interaction prompt.
- Brief descriptive information.

The preview must not unexpectedly interrupt movement.

### State 3 — Active media panel

Explicit interaction opens the full media information panel.

The user can inspect media information and operate interface controls.

Camera input should be appropriately released or suspended while interacting with the panel.

### State 4 — Media consumption

The user begins playback or opens the appropriate reader.

The application transitions into the selected consumption presentation.

## 9.3. Media information panel

Every supported media item must have a consistent contextual information panel.

The panel should contain, where applicable:

- Original artwork.
- Media title.
- Release year.
- Genres.
- Description.
- Duration.
- Ratings.
- Relevant cast and crew.
- Artist or author information.
- Playback progress.
- Watched status.
- Favourite status.
- Primary consumption action.
- Related media.
- Navigation information.

Content-specific controls must be available for seasons, episodes, tracks, chapters and extras.

## 9.4. Standard media actions

Users should be able to perform supported standard Jellyfin actions, including:

- Play.
- Resume.
- Start over.
- Pause.
- Seek.
- Stop.
- Mark as watched.
- Mark as unwatched.
- Add to favourites.
- Remove from favourites.
- Add to a playlist.
- Navigate to related media.

Only actions appropriate to the media type and user permissions should be displayed.

---

# 10. Media Playback and Consumption

## 10.1. General requirements

Media consumption is a fundamental product function.

The virtual world must never unnecessarily interfere with playback reliability, media quality or accessibility.

Jelly Town must use existing Jellyfin media-serving functionality.

Playback behaviour must respect browser capabilities, server configuration, user permissions and supported media formats.

## 10.2. Playback presentation modes

The long-term product must support four complementary presentation modes.

### Inline playback

Media plays within the contextual media panel while the world remains visible.

### Floating mini-player

Media continues playing in a compact floating player while the user explores the town.

### Fullscreen playback

Media occupies the available screen with conventional, distraction-free playback controls.

### Immersive playback

Media is presented within a virtual environment.

Examples include:

- Cinema projection screens.
- Personal home televisions.
- Outdoor cinema screens.
- Television studio viewing rooms.

Users should be able to switch between supported presentation modes without unnecessarily restarting playback or losing their current position.

## 10.3. Video controls

Video playback should provide:

- Play and pause.
- Seeking.
- Current position and duration.
- Volume and mute.
- Fullscreen.
- Audio track selection.
- Subtitle selection.
- Available quality options.
- Appropriate playback error messages.
- Resume functionality.

Additional controls may be provided when supported by Jellyfin and the browser.

## 10.4. Music playback

Users should be able to:

- Play individual tracks.
- Play albums.
- Browse album track lists.
- Skip tracks.
- Pause and resume.
- Adjust volume.
- Manage supported playback queues.
- Continue exploring while listening.

Music playback should remain active while navigating between compatible application interfaces.

Playback outside the active application depends on browser and operating-system capabilities.

## 10.5. Book consumption

Supported books should be accessible through a dedicated reading interface.

The reader should prioritise:

- Readability.
- Comfortable typography.
- Appropriate navigation.
- Adjustable presentation.
- Accessible controls.

Supported formats and available reading-position synchronisation depend on Jellyfin data and browser-compatible reading functionality.

## 10.6. Playback progress

Jelly Town should report standard playback progress through existing Jellyfin APIs.

Media-consumption state should remain consistent with other Jellyfin clients where supported.

Jelly Town must not maintain an independent persistent playback-history database.

## 10.7. Playback resource priority

Media playback must take priority over optional world-rendering effects.

When necessary, the application should reduce:

- Rendering frequency.
- Environmental animations.
- NPC activity.
- Shadow complexity.
- Decorative visual effects.

During fullscreen playback, unnecessary world rendering should be suspended.

---

# 11. Living World

## 11.1. Environmental simulation

Jelly Town should feel alive rather than resemble a static architectural exhibition.

The environment should include independently simulated activities that create a sense of an inhabited town.

All environmental simulation must occur within the client application.

## 11.2. Virtual time

The world should operate on an accelerated virtual clock.

A virtual day should be shorter than a real-world day.

The environment should transition naturally between:

- Morning.
- Afternoon.
- Evening.
- Night.

Time should influence environmental lighting, NPC activity, illuminated buildings and ambient sounds.

The simulation does not need to continue while the application is closed.

## 11.3. Weather

The town should support simulated weather conditions.

Potential weather conditions include:

- Clear skies.
- Clouds.
- Light rain.
- Fog.
- Snow, where appropriate.
- Seasonal variations.

Weather should influence lighting, environmental colours and selected animations.

Weather must not prevent users from accessing or consuming media.

## 11.4. Seasons

Seasonal variations may influence:

- Vegetation colours.
- Flowers.
- Trees.
- Ground appearance.
- Environmental decorations.
- Ambient weather.
- Public-space atmosphere.

Seasons should be simulated rather than require an external weather or calendar service.

## 11.5. Ambient activity

Environmental activities may include:

- Residents walking.
- Residents visiting shops.
- Public transportation movement.
- Birds flying.
- Butterflies.
- Swaying vegetation.
- Animated signs.
- Flowing water.
- Decorative particles.

Activity density should adapt to available rendering resources.

## 11.6. Ambient soundscape

The world should provide a subtle environmental soundscape.

Potential sounds include:

- Footsteps.
- Wind.
- Rain.
- Birds.
- Flowing water.
- Transportation.
- Building ambience.
- Gentle interaction sounds.

Ambient sound must remain independently adjustable.

Environmental audio should be reduced or muted when it interferes with media playback.

## 11.7. Media-driven events

The town may respond to observable changes in Jellyfin data.

Examples include:

- Newly added media buildings.
- New collection arrivals.
- Library-size milestones.
- Media-related celebrations.
- Recently available content.

Events may be derived from existing Jellyfin metadata or changes observed during the active session.

No historical event database or persistent event-tracking system is required.

## 11.8. Unrestricted access

Opening hours, weather, NPC behaviour and simulated events must never prevent media consumption.

All gameplay and environmental activity is optional.

---

# 12. Jelly Residents and NPCs

## 12.1. Resident identity

The inhabitants of Jelly Town are called Jellies.

Jellies are friendly, stylised creatures with soft, rounded, jelly-like bodies.

They provide atmosphere, personality and practical assistance.

## 12.2. Visual characteristics

Jelly characters should feature:

- Soft, rounded bodies.
- Expressive eyes.
- Friendly facial expressions.
- Minimal or absent limbs.
- Harmonised pastel colours.
- Gentle bouncing animations.
- Subtle squash-and-stretch movement.
- Role-specific accessories.

Characters should remain compatible with the low-poly visual direction.

## 12.3. NPC categories

The town should contain both ambient and interactive NPCs.

Ambient residents enrich the environment without requiring user interaction.

Interactive residents provide information, recommendations, navigation assistance and optional discovery activities.

## 12.4. Signature residents

Potential recurring characters include:

| Character       | Role                                |
| --------------- | ----------------------------------- |
| Mayor Jelly     | Town introduction and guidance      |
| Professor Jelly | Book and literary discovery         |
| Cinema Jelly    | Movie recommendations               |
| DJ Jelly        | Music discovery                     |
| Conductor Jelly | Transportation assistance           |
| Gardener Jelly  | Parks and environmental information |

Names and accessories may evolve during visual development.

## 12.5. Dialogue system

NPC interactions must use RPG-style dialogue boxes with predefined response choices.

Dialogue should be:

- Friendly.
- Concise.
- Relevant to the NPC's role.
- Easily skippable.
- Connected to useful actions.
- Consistent with the brand personality.

Potential response choices include:

- Recommend something to watch.
- Show recently added media.
- Help me find a location.
- Tell me about this district.
- Take me to the station.
- Explain how Jelly Town works.
- End the conversation.

NPC behaviour and dialogue must not require runtime AI.

## 12.6. NPC limitations

NPCs must not require:

- Persistent relationships.
- Saved conversation histories.
- Persistent quest state.
- Individual progression records.
- External language models.
- Background simulation while the application is closed.

---

# 13. Stateless Personalisation

## 13.1. Personalisation philosophy

Personalisation must be automatically derived from existing Jellyfin information.

The user should feel that the town reflects their media preferences without requiring an independent saved profile.

Jelly Town must not maintain persistent character, furniture, decoration or world-customisation records.

## 13.2. Player character

The player is represented as a Jelly resident.

The character may be generated from:

- Jellyfin username.
- Stable user identifier.
- Deterministic colour selection.
- Deterministic shape selection.
- Deterministic accessory selection.

Temporary manual appearance changes may be supported, but they must be explicitly session-scoped.

Manual character customisation is not essential to the initial product.

## 13.3. Personal home

Every user should have an automatically generated personal home.

The home serves as:

- The default starting location.
- A personalised media hub.
- A comfortable place to consume media.
- A visual representation of the user's existing Jellyfin preferences.

The home should be furnished automatically.

No manual construction or persistent decoration system is required.

## 13.4. Home facilities

Potential interactive home features include:

| Facility            | Function                             |
| ------------------- | ------------------------------------ |
| Television          | Continue watching and video playback |
| Record player       | Music playback                       |
| Bookshelf           | Book discovery                       |
| Computer            | Media search                         |
| Mailbox             | Recently added media                 |
| Poster display      | Favourite movies                     |
| Album display       | Favourite albums                     |
| Display cabinet     | Media-derived collectibles           |
| Building miniatures | Favourite or completed media         |
| Front door          | Return to town exploration           |

The home should evolve naturally as existing Jellyfin data changes.

## 13.5. Home decoration

Decorations may be derived from:

- Existing favourites.
- Available media-consumption history.
- Completed media.
- Frequently accessed content, where supported by available data.
- Existing collections.
- Deterministic decorative rules.

Users must not be required to manage furniture or save decoration arrangements.

## 13.6. Return home

A return-home action should always be conveniently accessible.

Returning home must not interrupt ongoing background media playback unnecessarily.

---

# 14. Passive Game Mechanics

## 14.1. Gameplay philosophy

Jelly Town should provide gentle, optional game-inspired rewards without becoming a progression-driven game.

Users should never need to grind, earn currency or complete tasks to access their media.

All persistent-looking progression must be derived from existing Jellyfin data rather than saved Jelly Town state.

## 14.2. Achievements

Achievements may reflect information such as:

- Number of completed movies.
- Number of watched television series.
- Number of favourites.
- Current media library size.
- Available music-consumption information.
- Media diversity.
- Existing collection statistics.

Illustrative achievements include:

| Achievement       | Derivation                                |
| ----------------- | ----------------------------------------- |
| Cinema Enthusiast | Watched movie count                       |
| A Growing Town    | Current library size                      |
| Collector         | Favourite media count                     |
| Story Explorer    | Completed literary media, where supported |
| Music Lover       | Available music-related consumption data  |

Achievements must be calculated dynamically.

They are not permanent unlock records.

If underlying Jellyfin data changes, the corresponding achievements may also change.

## 14.3. Collectibles

Media-inspired collectibles may include:

- Miniature buildings.
- Decorative posters.
- Album artwork.
- Book displays.
- Thematic ornaments.
- Media-related figurines.

Collectibles must be derived from existing media information.

They must not require a persistent game inventory.

## 14.4. Town milestones

Town milestones may be calculated from:

- Current building count.
- District size.
- Number of available collections.
- Media-category diversity.
- Other accessible library statistics.

Celebrations may occur when a milestone is reached during an active session.

Persistent milestone-unlock tracking is not required.

## 14.5. Optional discovery activities

NPCs may offer lightweight activities that encourage media discovery.

Examples include:

- Discover an unwatched movie.
- Explore a particular genre.
- Visit a recently added building.
- Find a related album.
- Explore a new neighbourhood.
- Choose a recommended title.

Activities must be optional and must not require saved quest state.

## 14.6. Explicit gameplay exclusions

Jelly Town must not introduce:

- Virtual currency.
- Paid cosmetics.
- Daily login rewards.
- Streak penalties.
- Energy systems.
- Health systems.
- Combat.
- Mandatory quests.
- Grinding.
- Progression-based media restrictions.
- Persistent game inventories.
- Permanent game-specific unlock records.

---

# 15. HUD and User Interface

## 15.1. UI visual philosophy

The interface must use a modern pixel-art hybrid design.

It should combine:

- Pixel-inspired decorative frames.
- Retro-inspired headings.
- Distinctive game-style icons.
- Modern readable typography.
- Accessible controls.
- Responsive layouts.
- Warm colours.
- Subtle animation.

Pixel-art styling must not reduce usability or readability.

## 15.2. UI colour palette

The primary interface palette should use warm wood and parchment colours.

| Colour role      | Reference value |
| ---------------- | --------------- |
| Dark panel       | `#302B27`       |
| Wooden frame     | `#514337`       |
| Parchment        | `#E8D6B2`       |
| Cream text       | `#F8EFDC`       |
| Primary green    | `#91B382`       |
| Golden highlight | `#D7B66F`       |
| Jelly accent     | `#9E89C7`       |
| Warning accent   | `#C98479`       |

Reference colours may be refined to satisfy contrast and accessibility requirements.

## 15.3. Typography

| Interface element | Typography direction                           |
| ----------------- | ---------------------------------------------- |
| Product wordmark  | Pixel-art lettering                            |
| Panel headings    | Pixel-inspired display typography              |
| Media titles      | Readable display typography                    |
| Descriptions      | Modern sans-serif                              |
| NPC dialogue      | Friendly, readable typography                  |
| Subtitles         | High-contrast readable typography              |
| Book content      | Comfortable reader typography                  |
| Input hints       | Compact monospace or pixel-inspired typography |

## 15.4. Adaptive HUD

The HUD must adapt to the current user activity.

During ordinary exploration, it should remain minimal.

Potential HUD elements include:

- Optional crosshair.
- Optional minimap.
- Current district.
- Contextual interaction prompt.
- Destination marker.
- Now-playing information.
- Subtle notifications.
- JellyPad access.

The HUD must not contain unnecessary game mechanics such as health bars, experience bars or currency counters.

## 15.5. Interface presentation

Interface presentation should adapt to the task.

| Interface          | Presentation                        |
| ------------------ | ----------------------------------- |
| Contextual preview | Small overlay                       |
| Media information  | Side panel or responsive equivalent |
| NPC dialogue       | Bottom dialogue overlay             |
| JellyPad           | Centred device-inspired interface   |
| Town map           | Large panel or fullscreen           |
| Settings           | Dedicated panel                     |
| Book reader        | Dedicated reading interface         |
| Video player       | User-selectable presentation        |
| Watch party        | Contextual social playback panel    |

Complex interfaces may temporarily occupy the entire screen when appropriate.

## 15.6. Interface consistency

All interface components should follow consistent conventions for:

- Buttons.
- Focus states.
- Selection states.
- Tabs.
- Lists.
- Search fields.
- Sliders.
- Dialogues.
- Tooltips.
- Progress indicators.
- Error messages.
- Navigation.
- Confirmation prompts.

Primary actions must be visually distinguishable from secondary actions.

## 15.7. Transitions

Interface transitions should be subtle, responsive and coherent.

Examples include:

- Side panels sliding into view.
- Contextual previews fading.
- Dialogue boxes appearing gently.
- JellyPad opening like a companion device.
- Brief fast-travel transitions.
- Small celebratory effects.

Ordinary transitions should generally target approximately 150–300 milliseconds.

Reduced-motion alternatives must be available.

---

# 16. JellyPad

## 16.1. Product concept

JellyPad is a portable in-world companion device that provides efficient access to Jelly Town's primary functionality.

It combines media browsing, search, navigation and application controls.

It should feel like a coherent part of the virtual world rather than an unrelated conventional website.

## 16.2. Applications

The planned JellyPad applications include:

| Application       | Purpose                                               |
| ----------------- | ----------------------------------------------------- |
| Directory         | Browse and search accessible media                    |
| Town Map          | Geographic navigation                                 |
| Continue Watching | Resume existing media                                 |
| Favourites        | View and manage Jellyfin favourites                   |
| Now Playing       | Control active media playback                         |
| New Arrivals      | Browse recently added media                           |
| Playlists         | Manage supported Jellyfin playlists                   |
| Watch Party       | Access supported SyncPlay functionality               |
| My Home           | Return to the personal home                           |
| Achievements      | View calculated achievements                          |
| Collectibles      | View media-derived collectibles                       |
| Settings          | Configure the current session                         |
| Administration    | Access the official Jellyfin administration interface |

Applications should be introduced progressively according to the development roadmap.

## 16.3. Global search

Global search must support finding accessible media regardless of the user's current geographic location.

Search results should provide appropriate actions such as:

- Open media details.
- Play immediately.
- Resume playback.
- Navigate to the corresponding building.
- Instantly travel to the building.
- View related media.

The user must not be required to physically travel to a building to consume its media.

## 16.4. Traditional browsing

JellyPad must provide efficient conventional media browsing through searchable lists, artwork and relevant filters.

The application should not attempt to reproduce every aspect of the official Jellyfin interface.

Traditional browsing exists to complement the spatial experience and ensure practical usability.

## 16.5. JellyPad-only mode

A lightweight JellyPad-only mode must be available.

This mode should support essential media browsing and consumption without rendering the 3D world.

It serves users who:

- Experience motion sickness.
- Use low-performance hardware.
- Prefer conventional browsing.
- Use unsupported 3D environments.
- Wish to conserve battery.
- Want to access media quickly.

The mode must not require separate infrastructure or persistent configuration.

---

# 17. Shared Media Consumption

## 17.1. Multi-user model

Jelly Town must support existing Jellyfin user accounts.

Each user independently reconstructs a town from their accessible media and relevant Jellyfin data.

Users with equivalent media access and generation inputs may see equivalent virtual towns.

However, they do not inhabit a shared live simulation.

## 17.2. Jellyfin SyncPlay

Shared media consumption should use existing Jellyfin SyncPlay functionality.

Subject to supported server versions and playback capabilities, users should be able to:

- Create watch parties.
- Discover available SyncPlay groups.
- Join supported groups.
- View participants.
- Participate in synchronised playback.
- Use supported shared playback controls.
- Leave a watch party.

## 17.3. Watch party presentation

Watch parties may be represented through themed local environments.

Examples include:

- Private cinemas.
- Personal home televisions.
- Outdoor cinemas.
- Shared viewing lounges.

These are independently rendered visual presentations.

The application must not imply that participants' live character positions or environmental states are synchronised.

## 17.4. Multiplayer exclusions

The committed product scope excludes:

- Real-time multiplayer exploration.
- Synchronised player movement.
- Live player avatars in the world.
- Player-to-player text chat.
- Voice chat.
- Player emotes.
- Visits to other users' homes.
- Shared environmental simulation.
- Persistent shared game-world state.
- Dedicated multiplayer infrastructure.

## 17.5. User permissions

The application must respect all existing Jellyfin access restrictions.

Restricted media must not be exposed through:

- Generated buildings.
- Posters.
- Search results.
- Maps.
- Recommendations.
- NPC dialogue.
- Personal home decorations.
- Watch party interfaces.

World generation must operate only on information available to the authenticated user.

---

# 18. Onboarding and Application Lifecycle

## 18.1. Authentication

Users must authenticate using existing Jellyfin accounts.

No separate Jelly Town account is required.

The application may retain authentication information solely for maintaining the login session.

## 18.2. Initial loading

The initial loading experience should combine cinematic presentation with progressive world generation.

Users should see an attractive introduction to the town while essential resources and media information become available.

The introduction should not unnecessarily delay media consumption.

## 18.3. Arrival experience

Users should ordinarily begin at their automatically generated personal home.

An optional cinematic arrival experience may introduce the town through locations such as Jelly Central railway station.

Repeated application launches should remain convenient.

## 18.4. Tutorial

Mayor Jelly should provide an optional tutorial covering:

- Movement.
- Camera controls.
- Building interaction.
- Media playback.
- JellyPad.
- Global search.
- Town map.
- Fast travel.
- Return-home functionality.

Tutorials must remain accessible on demand.

The application must not persist tutorial completion.

## 18.5. Character creation

Mandatory character creation is excluded.

The player's default appearance should be generated automatically.

Optional temporary appearance customisation may be introduced without delaying access to media.

## 18.6. Session lifecycle

A new application session should reconstruct the required world state.

A typical session may involve:

1. Authenticate or restore the permitted login session.
2. Retrieve accessible media information.
3. Prepare essential world-generation inputs.
4. Generate the initial home and surrounding area.
5. Make media browsing available.
6. Progressively generate additional neighbourhoods.
7. Stream relevant world detail as the user explores.
8. Perform standard Jellyfin media operations.
9. Discard Jelly Town-specific runtime state when the session ends.

The application must not depend on knowing whether the user has previously visited Jelly Town.

---

# 19. Performance and Scalability

## 19.1. Hardware philosophy

Jelly Town should target ordinary consumer hardware.

A dedicated gaming GPU must not be a fundamental requirement.

Target device categories include:

- Low-end integrated graphics.
- Ordinary laptops.
- Apple Silicon laptops.
- Modern desktop computers.
- Mobile devices.
- Tablets.
- Compatible television browsers.
- Devices with dedicated graphics hardware.

Supported device categories may expand progressively.

## 19.2. Graphics quality presets

The application should provide four graphics-quality presets.

| Preset   | Intended experience                          |
| -------- | -------------------------------------------- |
| Eco      | Reduced rendering cost and power consumption |
| Balanced | Standard visual experience                   |
| High     | Enhanced environmental detail                |
| Ultra    | Maximum supported visual quality             |

Presets may adjust:

- Shadows.
- View distance.
- Vegetation density.
- NPC density.
- Weather effects.
- Reflections.
- Particles.
- Rendering resolution.
- Environmental animation frequency.

Graphics quality must not change fundamental town geography, media availability or building identities.

## 19.3. Adaptive graphics quality

Jelly Town should support:

- Automatic initial hardware assessment.
- Automatic graphics-quality selection.
- Manual graphics presets.
- Optional adaptive rendering quality.
- Session-scoped manual overrides.

All application-specific graphics preferences must remain in memory.

No graphics settings may be persisted between sessions.

## 19.4. Library scalability

The long-term scalability validation target is 20,000 media buildings.

The application should support collections ranging from a few media items to extensive libraries.

The scalability target is not a hard product-level library limit.

Larger libraries should remain supported where resources permit.

## 19.5. Progressive generation

The application must not require every media building to be fully generated before the user can interact with the town.

World preparation should occur progressively.

Users should gain access to essential media functionality before all optional environmental content has been prepared.

## 19.6. Seamless world streaming

The world should appear continuous during ordinary exploration.

Visual detail may vary according to distance.

| Area                   | Visual detail                      |
| ---------------------- | ---------------------------------- |
| Immediate surroundings | Full relevant architectural detail |
| Nearby streets         | Moderately simplified detail       |
| Distant areas          | Simplified silhouettes             |
| Beyond relevant view   | Not actively rendered              |

Transitions should minimise noticeable visual pop-in.

Users should not encounter unnecessary loading screens between adjacent districts.

## 19.7. Runtime resource management

The application may use temporary in-memory resources to improve responsiveness.

These may include:

- Generated building descriptions.
- Geometry.
- Materials.
- Artwork.
- Media metadata.
- Active world regions.
- Navigation information.

Resources should be managed according to device capabilities and current user activity.

No application-managed persistent cache is permitted.

## 19.8. Performance targets

The following are initial UX validation targets rather than guaranteed performance measurements.

| Operation                                         | Target                                                     |
| ------------------------------------------------- | ---------------------------------------------------------- |
| Returning authenticated user reaches home         | Approximately 5 seconds under favourable conditions        |
| First meaningful interaction after authentication | Within approximately 30 seconds                            |
| Cached media panel opening                        | Under 200 milliseconds                                     |
| Search over available in-memory data              | Under 300 milliseconds                                     |
| Fast travel to a prepared destination             | Within approximately 2 seconds                             |
| Playback startup                                  | Within approximately 3 seconds under favourable conditions |
| Ordinary district transition                      | No explicit loading screen                                 |
| Eco rendering                                     | Approximately 30 FPS where supported                       |
| Balanced rendering                                | Approximately 60 FPS where supported                       |

Targets must be validated against representative hardware, network conditions, media collections and Jellyfin server configurations.

## 19.9. Eco Mode

Eco Mode should reduce power consumption through appropriate adjustments to:

- Frame rate.
- View distance.
- Rendering resolution.
- Environmental animations.
- NPC activity.
- Visual effects.
- Background rendering.

Where browser capabilities permit, the application may automatically adapt to battery-powered operation.

Manual Eco Mode must remain available.

---

# 20. Accessibility and Device Support

## 20.1. Accessibility philosophy

Users must be able to consume media without being forced to engage with first-person navigation.

Accessibility must take priority over purely decorative visual design.

Conventional interface components should target WCAG 2.2 AA where applicable.

Additional accessibility requirements must address the three-dimensional world.

## 20.2. Motion sickness prevention

Recommended default behaviours include:

- No camera head bobbing.
- No motion blur.
- No decorative camera shaking.
- Minimal camera acceleration.
- Comfortable movement speeds.
- Optional crosshair.
- Reduced-motion transitions.

Users should be able to adjust:

- Field of view.
- Camera sensitivity.
- Movement speed.
- Controller turning behaviour.
- Relevant animation intensity.

The JellyPad-only interface must provide an alternative to world exploration.

## 20.3. Visual accessibility

The interface should support:

- Readable text.
- Appropriate contrast.
- Adjustable text size.
- Readable font alternatives where appropriate.
- Clear focus indicators.
- Colour-independent media-status indicators.
- Reduced decorative effects.

## 20.4. Input accessibility

The application should progressively support:

- Keyboard and mouse.
- Touch input.
- Game controllers.
- Keyboard-only interface navigation.
- Remappable controls where practical.
- Clear input prompts.
- Accessible selection and focus behaviour.

## 20.5. Media accessibility

Media interfaces should support available:

- Subtitles.
- Captions.
- Audio-track selection.
- Volume adjustment.
- Readable playback controls.
- Accessible reading interfaces.

Environmental audio should be independently adjustable.

## 20.6. Responsive layouts

### Desktop

Desktop should support first-person exploration, keyboard and mouse controls, contextual side panels and shortcuts.

### Mobile and tablet

Mobile and tablet layouts should support touch movement, camera controls, responsive panels and suitable touch-target sizes.

### Television

Compatible television browsers should support large readable text, controller-oriented focus navigation and suitable playback controls.

Television support must not imply universal compatibility with all smart television operating systems.

## 20.7. Session-scoped preferences

Accessibility and control preferences must not be persisted by Jelly Town.

The application should use accessible defaults, available browser or operating-system accessibility signals and convenient session-scoped controls.

---

# 21. Reliability and Graceful Degradation

## 21.1. General principles

Optional visual features must not become single points of failure for media consumption.

When a subsystem is unavailable, the application should preserve as much useful functionality as possible.

## 21.2. Failure handling

| Situation                 | Expected behaviour                                 |
| ------------------------- | -------------------------------------------------- |
| Missing media artwork     | Display an attractive placeholder                  |
| Missing metadata          | Use generic procedural variations                  |
| Empty media library       | Display a welcoming empty-town experience          |
| Low rendering performance | Reduce optional visual effects                     |
| Unsupported 3D rendering  | Offer JellyPad-only mode                           |
| Slow network              | Retrieve and display information progressively     |
| Jellyfin unavailable      | Explain the connection problem                     |
| Authentication expired    | Request appropriate reauthentication               |
| Playback unsupported      | Explain the issue and offer supported alternatives |
| Playback interrupted      | Provide useful retry or recovery controls          |
| SyncPlay unavailable      | Preserve ordinary individual playback              |
| Generation interrupted    | Retry or reconstruct temporary world state         |

## 21.3. Recovery

Jelly Town must not require saved game recovery.

When necessary, the world may be reconstructed from current Jellyfin information.

Recovery actions must not delete or modify the user's media library.

## 21.4. Compatibility

The project must document supported Jellyfin server versions and browser environments.

Features that depend on specific server capabilities must degrade gracefully when unavailable.

---

# 22. Jelly Workshop

## 22.1. Purpose

Jelly Workshop is an internal development and visual content-creation environment.

It exists to support procedural architecture development, visual experimentation and systematic evaluation.

It is not a required component of the production Jelly Town experience.

## 22.2. Development workspaces

Potential Jelly Workshop workspaces include:

| Workspace           | Purpose                                             |
| ------------------- | --------------------------------------------------- |
| Architecture Studio | Develop architectural families                      |
| Building Generator  | Inspect individual procedural buildings             |
| Component Library   | Inspect architectural components                    |
| Media Preview       | Evaluate generation against representative metadata |
| Variation Gallery   | Compare many generated buildings                    |
| Street Preview      | Evaluate architectural coherence                    |
| Terrain Studio      | Inspect landscapes and geographic layouts           |
| Lighting Studio     | Evaluate lighting and weather                       |
| Character Studio    | Develop Jelly residents                             |
| Interior Studio     | Develop personal homes and media environments       |
| Performance Preview | Evaluate rendering complexity                       |

## 22.3. Variation evaluation

The Variation Gallery should allow developers to inspect large numbers of generated buildings.

It should help identify:

- Repetitive silhouettes.
- Incompatible components.
- Poor proportions.
- Unreadable signage.
- Clashing colour palettes.
- Missing architectural details.
- Excessive visual complexity.
- Inconsistent media representation.

## 22.4. Development independence

Jelly Workshop may use development-time tools, AI assistance and ordinary source or asset files.

Its development processes are not production application persistence.

Production assets must become part of the static Jelly Town build.

The deployed Jelly Town application must not depend on Jelly Workshop running.

## 22.5. Distribution boundary

Jelly Workshop is an internal development tool.

A publicly distributed community content-creation application is not a committed product requirement.

---

# 23. Distribution and Deployment

## 23.1. Static application distribution

Jelly Town must be distributable as a collection of compiled static web files.

The production build must contain all resources required for normal application operation.

It must support deployment as a replacement for Jellyfin's existing web client directory.

## 23.2. Distribution methods

The project should support:

| Method                 | Description                                                 |
| ---------------------- | ----------------------------------------------------------- |
| Static release archive | Replace the existing Jellyfin web directory                 |
| Docker packaging       | Existing Jellyfin server packaged with Jelly Town web files |
| Source builds          | Build the static application from source                    |

Docker packaging must not introduce a separate Jelly Town service.

## 23.3. Installation requirements

Installation should:

- Preserve the existing Jellyfin media library.
- Preserve existing Jellyfin user accounts.
- Preserve existing Jellyfin configuration.
- Preserve playback history and favourites.
- Avoid modifying Jellyfin backend functionality.
- Require no additional database.
- Be clearly documented.
- Be reasonably reversible.

The application should accommodate supported Jellyfin base-URL and reverse-proxy configurations.

## 23.4. Official administration interface

The official Jellyfin web administration experience should remain accessible through a bundled or separately retained copy of the official web client.

Authorised administrators should be able to access it through an appropriate Jelly Town shortcut.

Jelly Town should not reimplement the entire Jellyfin administration system.

The preserved official client must be compatible with the installed Jellyfin server version.

Its packaging, routing, authentication behaviour and licence obligations require validation.

The official client's own behaviour is separate from Jelly Town's stateless application requirements.

## 23.5. Reversibility

Users must be able to restore the official Jellyfin web client.

Uninstalling Jelly Town must not require migrating or recovering a Jelly Town database because no such database exists.

Installation documentation should explain how Jellyfin upgrades may affect replacement web files.

## 23.6. Updates

Updates should preserve the fundamental architectural constraints.

New releases may introduce:

- Additional architectural families.
- Improved visual components.
- Additional media features.
- New public facilities.
- Improved generation algorithms.
- Better performance.
- Accessibility improvements.
- Additional browser compatibility.

Because the town is reconstructed rather than saved, changes to generation algorithms may alter the appearance or layout of the world.

Generation changes should avoid unnecessary disruption where reasonably possible.

---

# 24. Open Source, Privacy and Community

## 24.1. Project licensing

Jelly Town should use the MIT licence for independently authored project code.

Third-party code, official Jellyfin components, fonts, textures, models, audio and other assets remain subject to their respective licences.

Dependency and asset licence compatibility must be validated before distribution.

## 24.2. Monetisation

Jelly Town should remain free and optionally donation-supported.

The product must not introduce:

- Advertisements.
- Mandatory subscriptions.
- Paid media districts.
- Premium architectural families.
- Paid cosmetics.
- Paid gameplay advantages.
- Artificial restrictions on ordinary functionality.

## 24.3. Privacy

Jelly Town must follow a privacy-focused product philosophy.

The application must not require:

- External analytics.
- Telemetry.
- Advertising services.
- External user accounts.
- External tracking services.
- External media-processing services.
- Runtime AI services.

During normal production operation, application communication should be limited to the relevant Jellyfin server.

## 24.4. Bundled resources

Essential resources must be included in the application distribution.

These include relevant:

- Fonts.
- Icons.
- Textures.
- Models.
- Materials.
- Audio resources.
- Procedural components.
- Branding assets.

The application must not depend on external resource CDNs during normal operation.

## 24.5. Community contributions

Community contributions may include:

- Architectural components.
- Architectural families.
- Procedural generation rules.
- Environmental assets.
- Character designs.
- Furniture.
- Translations.
- Accessibility improvements.
- User interface improvements.
- Performance improvements.
- Documentation.

## 24.6. Build-time content packs

Community content packs should be integrated at build time.

Potential content-pack categories include:

- Architecture packs.
- Environment packs.
- Character packs.
- Furniture packs.
- Regional architecture packs.
- Decorative asset packs.

Production builds may include selected content packs.

A runtime plugin marketplace, executable third-party extension system and persistent extension manager are outside the committed scope.

---

# 25. Public Demo Town

## 25.1. Purpose

Demo Town is a publicly accessible demonstration of the Jelly Town experience.

It should allow potential users to explore the product without installing Jellyfin or accessing a personal media server.

## 25.2. Demonstration content

Demo Town may use:

- Bundled fictional media datasets.
- Public-domain media.
- Appropriately licensed sample media.
- Appropriately licensed artwork.
- Representative metadata.
- Bundled environmental assets.

Demo Town must not expose real private Jellyfin libraries.

## 25.3. Demonstration capabilities

The long-term demonstration should showcase:

- First-person navigation.
- Procedural architecture.
- Thematic neighbourhoods.
- Media posters.
- Contextual media panels.
- JellyPad.
- Interactive Jellies.
- Environmental simulation.
- Personal home generation.
- Representative sample playback.
- Visual and accessibility settings.

Features should be introduced progressively as the production application develops.

## 25.4. Independence

Demo Town should remain stateless.

It must not require a separate persistent user database or account system.

The demonstration should accurately represent the product rather than imply unsupported capabilities.

---

# 26. Branding and Visual Identity

## 26.1. Brand identity

The official product name is Jelly Town.

The repository and package identifier is `jelly-town`.

The project must identify itself as an unofficial alternative web client for Jellyfin.

It must not imply official Jellyfin endorsement.

## 26.2. Slogan

**Your media. Your world.**

This slogan should serve as the primary promotional message.

## 26.3. Product description

Jelly Town transforms your Jellyfin media library into a cozy, explorable virtual town. Wander through charming neighbourhoods, discover your favourite movies, television series, music and books, and experience your media in an entirely new way.

## 26.4. Logo

The primary logo should combine:

- A Jelly House symbol.
- A pixel-art-inspired wordmark.

The Jelly House symbol combines a friendly Jelly creature with the recognisable silhouette of a house.

The symbol should remain identifiable at small sizes.

## 26.5. Application icon

The application icon should use the Jelly House symbol.

It should be suitable for:

- Browser favicons.
- Application shortcuts.
- Project branding.
- Repository artwork.
- Promotional materials.

The icon should remain simple, friendly and recognisable.

## 26.6. Brand mascot

The primary mascot is a soft, rounded Jelly creature.

The mascot should communicate warmth, curiosity and friendliness.

Individual residents may use distinctive colours, accessories and expressions while retaining a consistent character language.

## 26.7. Brand colours

### Primary colours

| Colour         | Reference value |
| -------------- | --------------- |
| Jelly Purple   | `#9B87C5`       |
| Meadow Green   | `#91B382`       |
| Warm Parchment | `#E8D6B2`       |

### Supporting colours

| Colour       | Reference value |
| ------------ | --------------- |
| Sky Blue     | `#94B5C8`       |
| Peach Pink   | `#D8A3AC`       |
| Golden Light | `#D7B66F`       |
| Warm Wood    | `#514337`       |

These values establish the initial brand direction rather than prohibit necessary visual refinements.

## 26.8. Brand personality

Jelly Town should feel:

- Cozy.
- Nostalgic.
- Welcoming.
- Playful.
- Curious.
- Relaxing.
- Suitable for all ages.
- Visually imaginative.
- Approachable without being excessively childish.

## 26.9. Naming conventions

| Name           | Purpose                      |
| -------------- | ---------------------------- |
| Jelly Town     | Production application       |
| Jellies        | Town inhabitants             |
| JellyPad       | In-world companion interface |
| Jelly Workshop | Internal development tool    |
| Demo Town      | Public demonstration         |
| Mayor Jelly    | Town guide                   |
| My Home        | Personalised residence       |

## 26.10. In-world place names

Representative place names include:

| Location            | Name                |
| ------------------- | ------------------- |
| Central hub         | Jelly Square        |
| Movie district      | Cinema District     |
| Television district | Television District |
| Music district      | Melody District     |
| Book district       | Literary District   |
| Central station     | Jelly Central       |
| Central park        | Jelly Gardens       |
| Town hall           | Jelly Town Hall     |
| Outdoor cinema      | Starlight Cinema    |
| Personal residence  | My Home             |

Street names should be generated deterministically using appropriate thematic naming rules.

Examples include Orion Street, Nova Avenue, Harmony Road and Melody Avenue.

## 26.11. Promotional website

The project should provide a visually rich promotional website centred on Demo Town.

The website should showcase:

- The virtual town experience.
- Representative screenshots.
- Gameplay demonstrations.
- Procedural media buildings.
- The public demonstration.
- Installation instructions.
- Compatibility information.
- Open-source repository access.
- Privacy and self-hosting principles.
- Optional donation information.

The website must clearly communicate that Jelly Town is a stateless alternative Jellyfin frontend.

---

# 27. Development Strategy

## 27.1. Development philosophy

Jelly Town should be developed through incremental, independently valuable releases.

The initial development strategy is a polished vertical slice rather than a broad implementation of every planned feature.

A small, visually distinctive and functional neighbourhood is preferable to a large but repetitive or unreliable world.

## 27.2. Development priorities

The highest initial priorities are:

1. Procedural architectural quality.
2. Reliable Jellyfin media playback.
3. First-person exploration.
4. Deterministic world generation.
5. Contextual media interaction.
6. Overall visual coherence.
7. Convenient media access.
8. Runtime performance.

Environmental simulation, broader media support, personal homes, achievements, shared playback and cross-device refinements should be introduced progressively.

## 27.3. Architectural quality

Procedural buildings are the signature visual feature of Jelly Town.

Development should evaluate architecture at both individual-building and neighbourhood scales.

The generator must produce convincing variety rather than rely on isolated successful examples.

Jelly Workshop should support systematic visual evaluation throughout development.

## 27.4. Product validation

Each development milestone should be evaluated against:

- Visual quality.
- Media playback reliability.
- Navigation usability.
- Architectural variety.
- Performance.
- Accessibility.
- Jellyfin compatibility.
- Stateless operation.
- Compliance with Decision 00.

No milestone may introduce prohibited persistence or additional backend dependencies.

---

# 28. Initial MVP — Version 0.1

## 28.1. Release name

**The First Street**

## 28.2. MVP objective

Deliver a polished, end-to-end movie-focused experience that demonstrates the fundamental Jelly Town product identity.

The MVP should allow a user to connect to their Jellyfin server, explore a charming cinema neighbourhood, recognise individual movies through distinctive buildings and consume those movies through a functional media interface.

## 28.3. MVP media scope

The initial MVP supports movies only.

Television series, music albums and books are deferred to subsequent milestones.

## 28.4. P0 requirements

The following requirements are essential to the initial vertical slice.

| Requirement                                   | Priority |
| --------------------------------------------- | -------- |
| Static drop-in Jellyfin web build             | P0       |
| Existing Jellyfin authentication              | P0       |
| Retrieve accessible movie library             | P0       |
| Retrieve movie metadata and artwork           | P0       |
| Deterministic world generation                | P0       |
| Generate a walkable cinema neighbourhood      | P0       |
| Generate architecturally distinctive cinemas  | P0       |
| Support representative architectural families | P0       |
| Display original movie posters                | P0       |
| Display movie titles                          | P0       |
| First-person movement and camera controls     | P0       |
| Intentional gaze-based contextual previews    | P0       |
| Explicit building interaction                 | P0       |
| Movie information side panel                  | P0       |
| Start and resume movie playback               | P0       |
| Functional basic media controls               | P0       |
| Standard playback progress reporting          | P0       |
| Fullscreen playback                           | P0       |
| Appropriate lighting and visual coherence     | P0       |
| Basic accessible media-browsing alternative   | P0       |
| Essential loading and error handling          | P0       |
| Media-permission enforcement                  | P0       |
| Complete compliance with Decision 00          | P0       |

## 28.5. P1 requirements

The following features should improve the initial experience where development resources permit.

| Requirement                                | Priority |
| ------------------------------------------ | -------- |
| Environmental decorations                  | P1       |
| Additional architectural variation         | P1       |
| Improved deterministic placement stability | P1       |
| Basic global search                        | P1       |
| Basic navigation assistance                | P1       |
| Ambient environmental sound                | P1       |
| Basic graphics presets                     | P1       |
| Enhanced media-status indicators           | P1       |
| Additional playback controls               | P1       |
| Public movie-focused demonstration         | P1       |

## 28.6. P2 requirements

The following features are not required to establish the initial vertical slice.

| Requirement                  | Priority |
| ---------------------------- | -------- |
| Day and night cycle          | P2       |
| Ambient Jelly residents      | P2       |
| Interactive NPC dialogue     | P2       |
| Weather simulation           | P2       |
| Additional public facilities | P2       |
| Personal home interiors      | P2       |
| Public transportation        | P2       |
| Shared playback              | P2       |

## 28.7. MVP world scale

The initial visual environment should prioritise a small, polished and representative cinema neighbourhood.

The number of fully detailed buildings visible at once should remain manageable.

Users with larger movie collections must not permanently lose access to their remaining movies.

Progressive generation and conventional media browsing should provide appropriate access as the world-generation system develops.

## 28.8. MVP success criteria

The MVP succeeds when a user can:

1. Install the static application into a supported Jellyfin installation.
2. Authenticate with an existing account.
3. Retrieve their accessible movie collection.
4. Enter a coherent and visually attractive cinema neighbourhood.
5. Move comfortably through the environment.
6. Distinguish movies through architecture, titles and artwork.
7. Approach a cinema and reveal a contextual preview.
8. Open the movie information panel.
9. Start or resume playback.
10. Switch to fullscreen.
11. Report supported playback progress to Jellyfin.
12. Return to exploration.
13. Reload the application and reconstruct equivalent buildings from equivalent inputs.
14. Perform these actions without additional infrastructure or prohibited storage.

---

# 29. Product Roadmap

## 29.1. Version 0.1 — The First Street

### Objective

Establish the fundamental product experience.

### Scope

- Movie-only support.
- Jellyfin authentication.
- Deterministic cinema generation.
- First-person navigation.
- Small polished neighbourhood.
- Original artwork.
- Contextual movie panels.
- Functional playback.
- Fullscreen playback.
- Basic accessible media browsing.
- Initial Jelly Workshop capabilities.

## 29.2. Version 0.2 — The Growing Town

### Objective

Expand the movie-focused experience into a broader media world.

### Scope

- Television series.
- Music albums.
- Books.
- Additional media building types.
- Multiple connected districts.
- Thematic neighbourhoods.
- Progressive world streaming.
- Automatic town expansion.
- Additional architectural families.
- JellyPad.
- Global search.
- Town map.
- Fast travel.
- Favourites.
- Continue watching.
- Supported playlist management.
- Background audio.
- Floating mini-player.

## 29.3. Version 0.3 — The Living Town

### Objective

Introduce atmosphere and environmental personality.

### Scope

- Accelerated virtual time.
- Day and night cycle.
- Simulated weather.
- Seasonal visual variations.
- Ambient Jellies.
- Interactive NPCs.
- RPG-style dialogue.
- Public facilities.
- Parks and plazas.
- Environmental soundscape.
- Animated scenery.
- Media-driven events.
- Optional discovery activities.

## 29.4. Version 0.4 — A Place Called Home

### Objective

Introduce automatically personalised spaces and passive progression.

### Scope

- Deterministically generated player identity.
- Automatically furnished personal home.
- Personal home media facilities.
- Media-derived decorations.
- Calculated achievements.
- Media-derived collectibles.
- Town milestones.
- Improved arrival experience.
- Optional Mayor Jelly tutorial.
- Convenient return-home functionality.

## 29.5. Version 0.5 — Movie Night

### Objective

Enhance shared media consumption.

### Scope

- Supported Jellyfin SyncPlay integration.
- Watch party creation and joining.
- Participant information.
- Synchronised playback controls.
- Locally rendered cinema environments.
- Immersive playback.
- Improved transitions between playback modes.
- Advanced media controls.

This milestone does not introduce real-time multiplayer exploration.

## 29.6. Version 1.0 — Welcome to Jelly Town

### Objective

Deliver a mature, everyday alternative Jellyfin client.

### Scope

- Complete planned architectural-family catalogue.
- Large-library scalability validation.
- Progressive generation and world streaming.
- Comprehensive accessibility.
- Adaptive graphics.
- Eco Mode.
- JellyPad-only mode.
- Public transportation.
- Refined cinematic onboarding.
- Supported desktop, mobile, tablet and television browser experiences.
- Comprehensive playback presentation modes.
- Improved reliability and compatibility.
- Mature deployment documentation.
- Public Demo Town.
- Promotional website.
- Consistent brand identity.
- Overall product polish.

## 29.7. Roadmap interpretation

Version numbers represent product milestones rather than delivery dates.

The order of individual features within a milestone may be adjusted based on technical validation and development dependencies.

The long-term vision must remain subordinate to Decision 00.

---

# 30. Explicit Non-Goals

The following capabilities are outside the committed Jelly Town product scope.

## 30.1. Infrastructure non-goals

- A dedicated Jelly Town backend.
- Additional production databases.
- Server-side Jelly Town plugins.
- Companion application containers.
- Custom production server runtimes.
- Cloud-hosted user profiles.
- Mandatory internet services.
- Runtime AI inference infrastructure.

## 30.2. Persistence non-goals

- Saved game files.
- Persistent browser application state.
- Stored world layouts.
- Stored building-generation records.
- Persistent character customisation.
- Persistent home decoration.
- Persistent game inventories.
- Custom Jellyfin preferences.
- Persistent graphics settings.
- Persistent onboarding completion.
- Application-specific cross-device state synchronisation.
- World backup and restoration.
- Offline application persistence.

## 30.3. Gameplay non-goals

- Combat.
- Competitive gameplay.
- Virtual currency.
- Grinding.
- Mandatory quests.
- Survival mechanics.
- Construction management.
- Manual town planning.
- Persistent game progression.
- Daily reward systems.
- Memory Book or persistent journal functionality.

## 30.4. Multiplayer non-goals

- Live shared virtual worlds.
- Real-time player movement synchronisation.
- Live player avatars.
- Player chat.
- Player emotes.
- Voice communication.
- Shared home visits.
- Dedicated multiplayer networking infrastructure.

## 30.5. Product non-goals

- Replacing the Jellyfin backend.
- Becoming an independent media platform.
- Managing media downloads.
- Reimplementing the full Jellyfin administration system.
- Aggregating multiple Jellyfin servers into one town.
- Requiring native applications.
- Runtime plugin marketplaces.
- Runtime AI-generated individual buildings.
- Runtime conversational AI residents.
- External advertising and analytics.

---

# 31. Product Acceptance Criteria

## 31.1. Architecture compliance

- [ ] Production deployment requires only the existing Jellyfin server and static web files.
- [ ] No additional application backend is required.
- [ ] No additional database is required.
- [ ] No Jellyfin server plugin is required.
- [ ] No prohibited browser storage is used.
- [ ] Only necessary authentication state may persist locally.
- [ ] No Jelly Town-specific information is persisted through Jellyfin APIs.
- [ ] Standard Jellyfin media operations retain their intended semantics.
- [ ] No mandatory external service is required.
- [ ] Reloading the application discards temporary application state.

## 31.2. World experience

- [ ] Accessible supported media is represented by individual buildings.
- [ ] Buildings are architecturally distinctive.
- [ ] Original artwork is prominently displayed.
- [ ] Equivalent generation inputs reproduce equivalent results.
- [ ] Districts and neighbourhoods are logically organised.
- [ ] Users can navigate between accessible buildings.
- [ ] Media remains accessible without physical exploration.
- [ ] World generation supports progressive preparation.
- [ ] Geographic changes are minimised when practical.

## 31.3. Media functionality

- [ ] Users authenticate with existing Jellyfin accounts.
- [ ] Media permissions are respected.
- [ ] Media metadata is presented correctly.
- [ ] Supported media can be consumed.
- [ ] Supported playback can be resumed.
- [ ] Standard playback progress is reported.
- [ ] Supported favourites and playlists operate through Jellyfin.
- [ ] Playback presentation switches preserve playback position where supported.
- [ ] Media consumption takes priority over optional rendering.
- [ ] Errors are communicated clearly.

## 31.4. Visual quality

- [ ] The environment follows a coherent low-poly storybook style.
- [ ] Architectural variation is meaningful.
- [ ] Media artwork remains recognisable.
- [ ] Interface styling follows the modern pixel-art hybrid.
- [ ] Environmental details enrich the atmosphere.
- [ ] Jelly characters follow a consistent visual language.
- [ ] Branding is recognisable and independent.
- [ ] Visual presentation remains readable.

## 31.5. Usability and accessibility

- [ ] Global media search is available.
- [ ] Direct playback is available without walking to a building.
- [ ] Navigation assistance is available.
- [ ] Motion sickness prevention options are available.
- [ ] Accessible media controls are available.
- [ ] Interface layouts adapt to supported devices.
- [ ] Reduced-motion alternatives are available.
- [ ] JellyPad-only mode provides an alternative to 3D exploration.
- [ ] Users are not required to complete gameplay activities.

## 31.6. Performance

- [ ] Ordinary consumer hardware is included in performance testing.
- [ ] Graphics quality can be adjusted.
- [ ] Adaptive quality preserves usability.
- [ ] Unnecessary rendering is reduced during playback.
- [ ] World detail is managed according to relevance and device capabilities.
- [ ] Large-library behaviour is tested.
- [ ] The 20,000-building scalability target is validated before claiming support.
- [ ] Runtime resources do not depend on persistent application caches.

## 31.7. Distribution and privacy

- [ ] Static release archives are available.
- [ ] Docker packaging uses the existing Jellyfin backend.
- [ ] Source builds are documented.
- [ ] Installation is reasonably reversible.
- [ ] Supported Jellyfin versions are documented.
- [ ] Official administration access is preserved through a validated packaging approach.
- [ ] Third-party licence obligations are satisfied.
- [ ] Required application assets are bundled.
- [ ] No mandatory telemetry or advertising is present.
- [ ] Demo Town uses appropriately licensed or fictional content.

---

# 32. Validation Boundaries

The following requirements represent intended product capabilities that must be technically validated before being claimed as fully supported.

| Area                       | Validation required                                       |
| -------------------------- | --------------------------------------------------------- |
| Jellyfin API compatibility | Supported server versions and feature behaviour           |
| SyncPlay                   | Supported group operations and synchronised playback      |
| Media formats              | Browser playback and available transcoding                |
| Book reading               | Supported formats and available progress information      |
| Background playback        | Browser and operating-system restrictions                 |
| Immersive playback         | Compatible video presentation capabilities                |
| Playback mode switching    | Continuity across supported presentation modes            |
| Administration access      | Official web client packaging, routing and authentication |
| Smart television support   | Browser capabilities and input support                    |
| Library scalability        | Representative 20,000-building performance tests          |
| Loading targets            | Hardware, library, server and network benchmarks          |
| Accessibility              | Interface and world-navigation evaluation                 |
| Licensing                  | Compatibility of bundled code and assets                  |
| Deterministic stability    | Behaviour under library and metadata changes              |

Where an intended capability conflicts with browser restrictions, Jellyfin limitations or Decision 00, the capability must degrade gracefully or be reduced in scope.

Technical limitations must not be addressed by silently introducing persistent application state or additional infrastructure.

---

# 33. Consolidated Product Decisions

| Decision                       | Final direction                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00 — Fundamental architecture  | Stateless, frontend-only drop-in replacement supporting standard Jellyfin operations                                                                                                |
| 01 — Product identity          | Cozy virtual world with integrated media consumption                                                                                                                                |
| 02 — World structure           | Seamless, deterministically generated, organically expandable town                                                                                                                  |
| 03 — Art direction             | Low-poly 3D world, pixel-art UI and cozy storybook atmosphere                                                                                                                       |
| 04 — Camera                    | First-person, character-based navigation                                                                                                                                            |
| 05 — Media representation      | One distinctive procedural building per supported top-level media item                                                                                                              |
| 06 — Playback                  | Contextual media panels and four complementary playback modes                                                                                                                       |
| 07 — Town planning             | Hybrid streets, semantic neighbourhoods, natural terrain, public facilities and multiple travel options                                                                             |
| 08 — Living world              | Client-side accelerated time, weather, seasons, Jellies and environmental activity                                                                                                  |
| 09 — Personalisation           | Automatically generated character and media-personalised home without saved state                                                                                                   |
| 10 — Game mechanics            | Data-derived achievements, collectibles and milestones without currency                                                                                                             |
| 11 — HUD and usability         | Adaptive HUD, JellyPad, global search, traditional browsing and supported cross-device interfaces                                                                                   |
| 12 — Multi-user experience     | Independent world simulation and supported Jellyfin SyncPlay                                                                                                                        |
| 13 — Onboarding                | Cinematic progressive generation, automatic home arrival and optional tutorial without persistent completion tracking                                                               |
| 14 — MVP and roadmap           | Polished movie-focused vertical slice and incremental development milestones                                                                                                        |
| 15 — Architectural design      | Ten thematic architectural families, metadata-driven variations, harmonised colours and deterministic generation                                                                    |
| 16 — Interaction design        | Modern pixel-art hybrid, adaptive interfaces, intentional previews, RPG dialogue and subtle transitions                                                                             |
| 17 — Performance               | Ordinary consumer hardware, adaptive graphics, 20,000-building target, Eco Mode and comprehensive accessibility                                                                     |
| 18 — Distribution and openness | Static archives, Docker packaging, source builds, preserved administration access, MIT licensing, donations, build-time content packs, internal Jelly Workshop and public Demo Town |
| 19 — Branding                  | Jelly House symbol, pixel-art wordmark, soft rounded Jellies, purple-green-parchment palette and cozy all-ages identity                                                             |

---

# 34. Final Product Principles

All future product and development decisions should be guided by the following principles.

## Media comes first

The virtual world exists to improve media consumption, never obstruct it.

## Every media item deserves an identity

Buildings should reflect the character of the media they represent.

## The town is generated, not saved

The virtual world must be reconstructed from existing Jellyfin data and bundled generation rules.

## Jellyfin owns persistent media data

Jelly Town must never become a separate persistent data platform.

## Exploration is optional

Users must always have efficient alternatives to walking through the world.

## Cozy does not mean complicated

The product should remain welcoming, relaxing and easy to understand.

## Quality before quantity

A small, polished experience is preferable to a large, repetitive or unreliable one.

## Accessibility is fundamental

Visual style and first-person navigation must never exclude users from their media.

## Privacy and independence are non-negotiable

No mandatory cloud services, telemetry, advertising or additional infrastructure.

## Keep the architecture simple

Every feature must respect the frontend-only, stateless nature of the application.

---

**Jelly Town**

**Your media. Your world.**

A cozy virtual town generated from your Jellyfin library, ready to explore whenever you open it.
