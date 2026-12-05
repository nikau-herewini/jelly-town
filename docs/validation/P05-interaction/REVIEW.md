# At the cinema door | review card

**Human verdict: accepted overall.** The reviewer replied "LGTM" when asked for pass or rework on the combined street and film panel. No individual ratings or input-device observations were supplied. These are six browser captures of the integrated P05 street and film controls. They are not a video of a physical input device or a screen-reader transcript.

| Moment | Normal | Reduced motion |
|---|---|---|
| Arrival at eye height | [![Normal street](plates/normal-establishing.jpg)](plates/normal-establishing.jpg) | [![Reduced-motion street](plates/reduce-establishing.jpg)](plates/reduce-establishing.jpg) |
| Intentional preview | [![Normal door preview](plates/normal-preview.jpg)](plates/normal-preview.jpg) | [![Reduced-motion door preview](plates/reduce-preview.jpg)](plates/reduce-preview.jpg) |
| Explicit ticket/details | [![Normal details](plates/normal-details.jpg)](plates/normal-details.jpg) | [![Reduced-motion details](plates/reduce-details.jpg)](plates/reduce-details.jpg) |

The source is the captured 1280 x 800 viewport, not a design mock. Open a plate at full size to inspect the actual text, poster and focus. Both modes use the same buildings, camera height, route and target. Reduced motion avoids added camera effects; it need not change the architecture or the ticket. Camera pose and image SHA-256 for each exposure are in [fixture.json](fixture.json).

**Agent inspection, not a human verdict:** the arrival frame clips the left edge of the near marquee and poster. At the door the upright ticket poster and entrance are recognisable; the lower-left preview supplies the full title without covering the door. In details the right-hand ticket leaves the street visible and outlines the focused full title. The small framed poster in the ticket is a thumbnail, not a substitute for the title text. These are observations about the supplied plates, not measured contrast ratios or a comfort rating.

## Questions presented at review

1. From the street view, can you find the approach and entrance? Can you distinguish the facade and pavement in this light?
2. Is the title identifiable at a useful distance? Is the poster recognisable, and is the full title available at the door and in details? Name any obscured text.
3. When the preview appears, is it clear what action opens the ticket? Once open, can you find focus, Play and Back? Does the panel read clearly against the street?
4. Do street and panel feel like the same picture house? Note whether the pixel-inspired framing helps or gets in the way.

Report **pass**, **rework**, or **not assessed**, and the plate or transition that motivated the decision. It is fine to give an overall judgment only; that is not five separate rubric scores.

## Input and speech are different checks

- **Automated keyboard and AX:** the built entry on the real restricted lab was tested from login to non-first-film playback and back with no pointer input. An assertive recovery alert and useful focus were observed after forced renderer creation failure. See [results](RESULTS.md).
- **Human keyboard-only user:** NOT TESTED. Check film selection, playback, Stop, Back, and whether you can see where you are without touching a mouse.
- **Named screen reader/browser:** NOT TESTED. Record the reader, browser, task and what was actually announced, including confusing or missing names. The AX tree is not a substitute.
- The portable review aid also offers the actual directory, details and native player with a memory-only practice account and a ten-second original local reel. Use the second row, Play, Stop and Back. No real server credentials are needed. A response from the rehearsal is a **human fixture observation**; distinguish it from a check on the restricted-server pairing. For a new local copy, see [reproduction](REPRODUCE.md).

Still images cannot establish comfort, announcement quality, physical alt-tab, audio output or accessibility conformance. No claim of any of these is requested from someone who only looked at the pictures.
