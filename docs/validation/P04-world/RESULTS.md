# P04 | A growing directory, a bounded street

**Overall: PARTIAL.** On the fixed diagnostic, 20,000 synthetic films remained addressable without 20,000 detailed buildings. At every size the walking segment mounted 6, then 8, then 6 cinemas. The busiest sampled station across the four sizes needed 13. The same six home identities and settled resource counts came back on every return. **This does not demonstrate acceptable frame times on an integrated GPU.** Even on the software runner, a typical walking frame and a boundary change had very different costs.

| Gate | Result | Evidence and limit |
|---|---|---|
| W1: whole directory and distant detail | **PASS** | Node reconciled every ordinal/key and independent extent. Built Chromium opened the last film and an interior film; actual detail was visible at the farthest occupied cell at each size. Not a walk of every cell. |
| W2: bounded active ownership | **PASS** on this route | One 3 x 3 window; no silent omissions. All caps held, including transient estimates. Five settled measured returns matched a warmed baseline at each size. No claim about native frees or exact VRAM. |
| W3: fixed route and Eco frame time | Instrumentation **PASS**; reference gate **BLOCKED** | All 12 timing-eligible software circuits included replacement stalls. None met both Eco numbers. This is neither a pass nor a failure on the absent laptop. Balanced **NOT TESTED**. |
| W4: browse, selection and media priority | **PASS** for local synthetic inputs | Browse preceded 3D, all measured ID/title/panel clocks passed, and the same local video advanced in actual fullscreen while world work stopped. Remote Jellyfin startup, product fast travel and home arrival **NOT TESTED** here. |

[Protocol](EXPERIMENT.md) fixed at `bb2981f`. Application and final runner: `a018dd5f56f2196364923d4e64ab7795fc2cf361`. [Run index](run.json) · [first capture](sample/overview.json) · [fresh locked replay](replay/overview.json) · [comparison](comparison.json) · [adverse trials](HISTORY.md) · [eight photographs](REVIEW.md) · [reference procedure](REPRODUCE.md).

## Conditions

Debian 12 amd64, shared Ryzen 7 5700U host, 16 logical CPUs and 61,187 MiB visible. Chromium 156.0.8078.108, WebGL 2, ANGLE Vulkan **SwiftShader Device (Subzero)**. No accessible hardware render device, physical display, measured thermal state or fixed laptop power profile. Fixed 1280 x 720 CSS **and** buffer, DPR 1, normal motion, no adaptive density or dynamic shadows. Node 24.22.3, npm 11.19.1, Three 0.187.0, Playwright 1.65.1, Vite 8.4.0. One local static nonpersistent diagnostic, twenty 4x P02 print designs and the original P05 leader. No Jellyfin connection, authentication, media negotiation, external art or production service.

Three fresh contexts per size, new empty browser stores, cache disabled and HTTP `no-store`. Only the third context runs the warm-up, five measured returns and reel. A loopback test listener admitted only verified static bytes. No Three chunk, poster, reel or GL attempt before opt-in. No network/unknown cache hit or unexpected origin, no residual cookies, local/session storage, IndexedDB, Cache Storage or registered service workers. Embedded-image reuse during native media controls is counted separately. These are scoped observations, not a general storage or security certification.

## W1 | What grew, and what did not

| Films / full keys | Metadata bytes¹ | Occupied cells | Farthest cell | Film there | Address there | Missing art |
|---|---|---|---|---|---|---|
| 100 | 69,672 | 58 | 27,0 | movie-00100 | parcel/000012/3 | 5 |
| 1,000 | 702,292 | 556 | 276,0 | movie-01000 | parcel/000124/7 | 52 |
| 5,000 | 3,512,730 | 2,772 | 1384,0 | movie-04990 | parcel/000624/5 | 263 |
| 20,000 | 14,050,761 | 11,086 | 5541,0 | movie-20000 | parcel/002499/7 | 1052 |

¹ UTF-8 JSON rows, not object heap or art bytes. The 20,000 input had 4,000 films in each family, 20,000 distinct synopses, 18,948 item-specific art tags, 2,500 blocks and 59,998 graph nodes. The farthest cell is the maximum squared signed-grid distance from arrival with fixed numeric ties; it is **not** necessarily the highest ID. At 5,000, the far station is `movie-04990` even though the directory still opens `movie-05000`. The oracle compared arrival, middle, far and 18 signed-edge probes per size with exhaustive overlaps. Every browser directory mounted at most 24 buttons; it also resolved a full title, opened `movie-00013` and restored focus to both selected rows on Back.

The oracle verifies keys and geometry; GL witnesses verify an actual camera and draw. Neither proves readable pixels. [Agent inspection of the photographs](REVIEW.md) found an entrance, abbreviated title and real print at all four far stations. Those views reuse P02 art; this is not evidence for thousands of unique decoded posters or independent human judgement.

## W2 | Actual owners and repeated returns

Peak values below are for each completed long route, including the warm-up. Last column counts actual closed bitmaps over that trial, not just the last window.

| Films | Cinemas | Queued | Maps | Materials | Collision proxies | Peak est. MiB | Bitmaps closed |
|---|---|---|---|---|---|---|---|
| 100 | 12 | 11 | 24 | 28 | 1,072 | 62.97 | 210 |
| 1,000 | 12 | 11 | 24 | 28 | 1,066 | 63.39 | 240 |
| 5,000 | 13 | 12 | 26 | 30 | 1,204 | 66.60 | 246 |
| 20,000 | 12 | 11 | 24 | 28 | 1,136 | 63.39 | 228 |

Fixed caps: 9 cells, 20 cinemas, 2 active jobs, 20 queued, 2 live bitmaps, 40 maps, 32 geometries, 96 materials, 2,000 collision part proxies, 96 MiB estimated texture/bitmap residency. Across the fixed inputs: 9 cells, at most 2 active jobs, 1 observed live bitmap and 13 owned geometries. Jobs drain before a replacement. The old owner detaches, cancels, disposes and zeros its canvases before the new detail is built. The renderer never cuts the eligible set down to fit. Independent observations cover GL submissions/uploads and bitmap opens/closes; disposal calls and Three resource counters are not independent confirmation of a driver free.

At settled home on **all 20 measured returns per run**: the same six movie keys, 9 cells, 12 maps, 13 geometries, 16 materials, 523 proxies, 36,824,888 estimated bytes, zero queued/active jobs or open bitmaps. Three reported 5 geometries, 9 uploaded textures and 3 programs; the home draw issued 14 calls / 6,666 triangles. The runner checked 5 replacements in each of 6 circuits, not repeated reads of a static scene. The maximum estimate observed was **66.60 MiB** (at 5,000), below 96 MiB. It includes canvas RGBA, base texture plus mips, full live bitmap RGBA and one drawing-buffer color plane. It excludes depth, swapchain, blobs, driver/decode scratch, deferred release, geometry and process memory.

The plan still costs memory. In the 20,000 first capture, the Node model and oracles took 2.03 s total wall time; the process ended that size at 364.6 MiB RSS. Node ran all sizes in one process. In the third browser context, exposed used JS heap went from 14.2 MB at browse to 76.5 MB at first street (decimal MB), then varied across returns. These observations are not budgets, garbage-collection guarantees or evidence of constant total memory. The receipts separate process CPU/wall, peak RSS, CDP and browser heap; no forced GC.

**Locked difference retained.** At 1,000, the first capture's cumulative peak reached 66,468,236 bytes at the third measured mid stop; replay peaked at 66,025,868. The settled mid estimate was identical (64,698,764). The excesses equal the RGBA sizes of different active prints (1,769,472 versus 1,327,104 bytes); workers can finish in different orders. An extra [bit-identical peak test](history/replay-exact-peaks.json) therefore failed. All actual settled owners, keys and returned counts matched, both peaks stayed below the **unchanged** cap, and this is not progressive retained growth. Both raw observations are kept.

## W3 | The turn is cheap compared with replacing the window

The P05 walker actually moved east 864 cm over 72 draws, turned 180 degrees and walked west 288 cm over 24 draws. With unrounded feet the signed seam changed at steps 66 and 79. The middle and far stops are benchmark controls on supported pavement, not shipped fast travel. A draw-to-draw interval includes any wait for release, composition, HTTP/decode and the next submission. It is neither a fixed 50 ms simulation tick nor GPU execution/display latency. The far photograph paused only the excluded warm-up.

First capture; milliseconds, nearest rank, **104 intervals per repeat** (94 steady walking, 10 replacement/transfer/control). Per-frame calls, triangles, uncapped intervals and station/mount ledgers are in the [sample](sample/overview.json) and [replay](replay/overview.json) bundles.

| Films | Repeat | Median | p95 | Max | >50 / >100 ms | Walk / transition p95 | Max calls / triangles |
|---|---|---|---|---|---|---|---|
| 100 | 1 | 22.6 | 121.0 | 272.6 | 9 / 7 | 46.6 / 261.9 | 18 / 14,330 |
| 100 | 2 | 22.2 | 113.9 | 274.2 | 8 / 7 | 43.5 / 251.1 | 18 / 14,330 |
| 100 | 3 | 23.0 | 113.6 | 261.6 | 8 / 7 | 34.3 / 261.6 | 18 / 14,330 |
| 1,000 | 1 | 22.6 | 124.1 | 284.5 | 10 / 7 | 48.2 / 236.6 | 18 / 13,830 |
| 1,000 | 2 | 22.9 | 118.4 | 279.5 | 8 / 7 | 43.3 / 261.5 | 18 / 13,830 |
| 1,000 | 3 | 23.0 | 123.0 | 278.4 | 9 / 7 | 44.9 / 262.0 | 18 / 13,830 |
| 5,000 | 1 | 23.0 | 122.1 | 283.5 | 9 / 7 | 39.3 / 274.4 | 18 / 16,010 |
| 5,000 | 2 | 22.7 | 117.9 | 282.2 | 10 / 7 | 48.2 / 282.2 | 18 / 16,010 |
| 5,000 | 3 | 23.4 | 128.5 | 274.3 | 8 / 7 | 42.9 / 263.8 | 18 / 16,010 |
| 20,000 | 1 | 23.1 | 117.3 | 279.1 | 9 / 7 | 45.1 / 262.2 | 18 / 14,982 |
| 20,000 | 2 | 23.1 | 121.7 | 289.0 | 9 / 7 | 38.7 / 269.3 | 18 / 14,982 |
| 20,000 | 3 | 22.9 | 108.7 | 280.2 | 8 / 7 | 42.2 / 258.1 | 18 / 14,982 |

The locked replay's 12 eligible medians ranged from 22.4 to 24.7 ms; p95 ranged from 111.7 to 128.8 ms. Neither run met the p95 target in any timing-eligible repeat. At 20,000 in the first capture/first measured circuit, the middle mount took 92.2 ms including query and release, with 20.1 ms synchronous composition and 70.8 ms for the fetch/decode worker batch. The subsequent frame includes submission, scheduling and uploads too. Renderer `mountMs` starts after eviction; the route mount clock includes eviction. These are wall clocks on software, not measurements of separate GPU, network-server or codec execution costs. A single FPS average would hide this result.

The Eco gate requires median <=34 ms **and** p95 <=50 ms in each measured circuit at each claimed size on an ordinary, named, verified integrated GPU. CPU branding is not a graphics backend. See [how to run the identical candidate on a laptop](REPRODUCE.md#reference-laptop-procedure-still-required). No Balanced candidate or universal 20,000-building claim.

## W4 | Separate clocks and local playback

Independent paint clocks for the first capture: min-max ms across **all three** cold contexts, not per-size best cases. The app's own paint measurements and each individual cold value are in the receipts. Navigation-to-street includes the scripted directory actions; opt-in-to-street is the isolated world startup measure.

| Films | Nav to browse | Opt-in to street | Nav to street | Last ID | Title scan | Last panel | Interior panel |
|---|---|---|---|---|---|---|---|
| 100 | 76.5-257.5 | 480.2-611.6 | 1026.4-1468.1 | 23.2-54.8 | 16.7-28.8 | 17.9-24.1 | 27.7-28.4 |
| 1,000 | 75.8-94.4 | 527.7-544.2 | 1122.0-1135.8 | 18.2-21.3 | 19.7-24.6 | 24.5-25.6 | 28.0-29.3 |
| 5,000 | 86.0-96.4 | 745.5-794.4 | 1363.2-1405.0 | 19.4-23.3 | 20.0-26.0 | 22.9-24.8 | 27.8-28.5 |
| 20,000 | 104.7-119.5 | 1562.1-1594.3 | 2214.9-2234.7 | 17.9-25.5 | 18.7-21.2 | 23.7-25.2 | 28.5-28.9 |

Each search was below 300 ms and each cached panel below 200 ms in both runs. Browse and detailed walkable street were below the favourable 30 s threshold with local files. The first draw had actual titles, artwork, collision and input geometry. It was not an empty scene becoming visible before content.

The 10 s original H.264/AAC leader used a **real native video and true browser fullscreen** after several live idle world draws. Startup is the local request to the first observed advance beyond the initial presented video frame, independent of scene startup. Below: the independent observer's one continuous fullscreen interval, not just an HTTP response or a readyState. The app's own callbacks and media checks also passed.

| Films | Local startup ms | Observed wall ms | Media s | Decoded frames | World frames / GL calls / uploads | Return draws¹ |
|---|---|---|---|---|---|---|
| 100 | 343.8 | 2100.4 | 2.060 | 42 | 0 / 0 / 0 | 2 |
| 1,000 | 140.0 | 2102.9 | 2.063 | 42 | 0 / 0 / 0 | 2 |
| 5,000 | 140.1 | 2102.2 | 2.062 | 42 | 0 / 0 / 0 | 2 |
| 20,000 | 121.4 | 2100.0 | 2.060 | 43 | 0 / 0 / 0 | 2 |

¹ App-confirmed post-exit draws; the independent GL counter also advanced after exit. Same video and local source, no optional world work in the qualifying interval, and at least two further decoded seconds per size. Replay again met those checks. This is not a claim about audio output, remote playback startup, transcodes or saved progress. P01/P05 remain the evidence for the restricted-server path.

## Disposition

Keep the directory independent of the renderer. Reuse the signed index, origin rebasing, bounded owner, explicit disposal and media-priority checks as candidates. Investigate the stalls on the named device before committing to this scheduling strategy. Avoid adopting the test route, fixed-density cap or static artwork transport as release defaults. The fixed-input replay and prior non-live regressions are listed in [the run index](run.json). Reference hardware, additional device coverage and the Phase 4 decision remain open.
