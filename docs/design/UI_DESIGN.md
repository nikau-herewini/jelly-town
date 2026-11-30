# Jelly Town — UI and Interaction Design

Status: agreed product direction. PRD §§9–10, 15–20 and Decision 00 govern. This document describes behaviour and appearance, not framework/component implementation. See BRANDING.md for identity and ../ROADMAP.md for release scope.

## Design language

Modern pixel-art hybrid: decorative pixel-inspired frames, icons and headings with readable modern body text, accessible focus, responsive layouts and standard media controls. Warm wood/parchment theme: dark panel `#302B27`, wood `#514337`, parchment `#E8D6B2`, cream `#F8EFDC`, green `#91B382`, gold `#D7B66F`, Jelly accent `#9E89C7`, warning `#C98479`. Reference colours may be adjusted for contrast. Pixel type is for personality, not long descriptions, subtitles or books.

## Interaction state contract

| State | Entry | Presentation | Exit |
|---|---|---|---|
| Exploration | World ready or panel closed | Minimal adaptive HUD | Nearby intentional gaze or explicit UI action |
| Preview | Nearby building held in gaze briefly | Small title, artwork/status, prompt | Look away, leave range, interact |
| Details | Explicit interaction or search result | Contextual side panel; release camera input | Close/back, choose playback, navigate |
| Consumption | Explicit play/resume/read | Selected player or reader mode | Stop, back or switch presentation |

Do not autoplay a movie or open a full panel merely by walking past. Gaze threshold and dwell duration are tuning parameters, not decided values. Restore comfortable controls on close. Search and JellyPad can open details or playback directly without a world visit.

## HUD and layout

Exploration HUD: optional crosshair/minimap, district, contextual prompt, route marker, now playing, subtle notifications and JellyPad access. No health, currency or experience counters. Use overlays for lightweight tasks and dedicated screens for complex ones. Side panel for media details, bottom overlay for NPC dialogue, centred JellyPad, large/fullscreen map and dedicated reader/settings as appropriate. Keep the town visible where useful; do not sacrifice readable content to preserve it.

## Media panel

Suggested hierarchy: location/type label; artwork and title; year/genre/duration/rating where available; description; progress/status; prominent Play or Resume; secondary Start over, favourite, watched status and playlist actions; relevant metadata; related titles and navigation. Missing metadata should be omitted gracefully. Long titles may wrap or truncate in compact views, with full text available in details.

Movies show extras where supported; TV shows seasons/episodes; albums tracks and artist; books author and supported reading controls. All persistent media actions are ordinary Jellyfin operations only. Do not store interface choices, game progress or other custom state in Jellyfin.

## Playback modes

| Mode | Behaviour |
|---|---|
| Inline | Media in contextual panel, town visible |
| Mini-player | Compact video while exploring, controls accessible |
| Fullscreen | Distraction-free conventional controls; suspend unnecessary rendering |
| Immersive | Video on a locally rendered cinema/home/outdoor screen |

Preserve position and continuity when switching supported modes. Do not guarantee unsupported browser behaviour. Music can continue during compatible exploration and interface navigation; background operation outside the active app depends on platform. Expose play/pause, seek, time, volume, subtitles, audio track and quality options as supported. Playback errors need useful recovery and a fallback mode. Book reader prioritises comfortable text and navigation, with progress integration only if supported.

## JellyPad

Device-inspired interface with consistent app navigation, search, selection and back/close behaviour. Planned apps: Directory, Town Map, Continue Watching, Favourites, Now Playing, New Arrivals, Playlists, Watch Party, My Home, Achievements, Collectibles, Settings and Administration (authorised users, validated official-client access).

Directory supports searchable media lists and filters, details, immediate play/resume, route guidance and instant travel. It is not a full official-client clone. JellyPad-only mode provides usable media browsing and playback without 3D rendering, including unsupported hardware and motion-sensitive users.

## NPCs, map and notifications

RPG dialogue: resident portrait/name/role, concise message, predefined choices, clear dismiss/back. Useful actions can recommend accessible media, show arrivals, guide travel or start optional tutorial. No saved conversation or AI dependency.

Map: current location, streets, districts, public facilities, buildings, transport, destination and route; search results link to navigation and direct consumption. No restricted media markers.

Notifications should be small, dismissible and nonblocking; derive new arrivals from current data or observed session changes. Do not claim persistent unread or unlock history.

## Shared playback

Use supported Jellyfin SyncPlay group controls, participant information, join/leave and synchronised playback. Distinguish locally rendered viewing environment from shared playback state. No player chat, emotes or live avatars.

## Responsive and accessible behaviour

Desktop: keyboard/mouse, contextual side panel and shortcuts. Mobile/tablet: touch navigation, bottom sheets or dedicated panels, sufficient target sizes. Compatible TV browser: readable distance typography and controller focus navigation. Provide keyboard-only media browsing, visible focus, colour-independent status, screen-reader-friendly conventional interfaces, text size controls, subtitle/audio controls and reduced motion. No default head bob, motion blur or camera shake; session controls for FOV, movement and sensitivity, and controller turning where supported. WCAG 2.2 AA is a target for applicable conventional UI, not a certification claim.

Transitions should generally target 150–300 ms with reduced-motion alternatives. Camera/input capture must not trap the user. Onboarding is short/skippable, tutorial on demand; no first-visit tracking. Graphics/accessibility/UI preferences are session-only; use accessible defaults and available OS/browser signals. No application-managed browser storage except login state.

## Review checklist

- Preview is nonintrusive; explicit interaction is clear.
- Every media action is reachable without exploration.
- Close/back restores control and does not unnecessarily stop playback.
- Loading, missing content, permission and playback errors are understandable.
- Controls work without relying solely on colour, sound or pointer input.
- No custom state survives reload; standard Jellyfin media actions do.
