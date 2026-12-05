# Reproduce the world benchmark

This is a standalone development benchmark of a proposed Eco configuration. It does not need Jellyfin, credentials, an installed web client, live media, external artwork or a GPU service. It does **not** test an end-to-end release. Use the revision in [the receipt](run.json), its `.node-version` and `package-lock.json`. Use a fresh checkout; keep previous evidence. Use the [fixed protocol](EXPERIMENT.md), not a resized window or a smaller catalogue to replace a failed case.

## Software evidence (Linux)

Use unprivileged Node 24.22.3, npm 11.19.1, and Chromium. The default executable is `/usr/bin/chromium`; `P04_CHROMIUM` may name another installed Chromium. The result is for that specific version. Test the **built** entry:

```sh
umask 077
ulimit -c 0
npm ci --no-audit --no-fund
npm run typecheck
npm test
npm run test:p04
```

- `test:p04:model`: independent Node checks on the four fixed prefixes, full-ID/page lookup, parcel reconciliation, boundary queries and supported routes. Output: `dist/p04-model.json`. Times/heap/RSS include the oracle where labelled. Do not infer device memory or drawing time from these figures.
- `build:p04`: emits `dist/p04/` only. Checks the twenty P02 originals and expands each pixel to a 4 x 4 square in the emitted PNGs. `dist/p04-source.json` binds build inputs; `dist/p04-build.json` maps actual JS chunks. Neither file is installed into Jellyfin.
- `test:p04:browser`: serves only verified static bytes on an ephemeral loopback listener. It checks each PNG's actual expanded pixels, validates the requested design and item tag, and uses a new nonpersistent context for each cold start. All HTTP responses use `no-store`, and Chromium caching is disabled. Only the third cold load of each size executes the full circuit trial and presentation. Review **all** case/check states, not just the final console line. Earlier redacted runs and their photographs have separate directories under `dist/p04-run/`.
- Development-only subset after building: `node tools/p04/browser.mjs --size=100`. A subset never replaces the four-size trial. Default Chromium is explicitly headless/SwiftShader. Its frame intervals, images and counters help identify bottlenecks but cannot pass the hardware gate.

The clock for a frame is monotonic after a real draw submission until the next draw submission. The 50 ms value is a simulation input, **not** a measured frame time. Mounted titles/posters, driver uploads, bitmaps, input movement, cells and full-array percentile calculations have independent witnesses. GPU memory allocation, surface temperature, power draw and physical display latency are **not** obtainable from these numbers. The local reel measures neither network startup nor Jellyfin transcoding.

### Compare and share receipts

Keep the original `dist/p04-model.json`, `dist/p04-run/browser.json` and photograph hashes. The offline formatter `tools/p04/evidence.mjs` in the evidence revision can project a completed four-size trial into an **empty** directory. It reads receipts only; it does not fetch assets, run the browser or change the verdict. Supply `--browser-revision` only when independently known (for example a clean, pinned checkout). A packaged FAIL remains FAIL. Review any operator-supplied metadata manually before sharing.

```sh
node tools/p04/evidence.mjs dist/p04-run/browser.json dist/p04-model.json dist/p04-share
```

`overview.json` links a column-labelled frame ledger for each size and includes the hashes of the original inputs. For a locked replay compare the source/build bytes, 4 reconciled models, signed crossings, station and return identities, actual resource counts and within-cap peaks. Check each run's own latency/media gates. Do not require wall times or peak estimates including concurrent in-flight bitmaps to be bit-identical. [The published comparison](comparison.json) distinguishes those cases.

## Reference laptop procedure (still required)

1. Use an ordinary laptop with a known integrated GPU and a local visible desktop. Record the laptop **model**, OS, CPU/RAM, actual integrated adapter, graphics driver, browser version, fixed power mode and thermal conditions if available. Do not supply a serial number, device owner, machine name, account, token, private path or a screenshot of an entire system-information page. A discrete GPU, SwiftShader, a headless/remote desktop, or an unknown adapter does not qualify.
2. From the named build, install dependencies and build as above. A supported local Linux/Chromium environment needs a display connection and a working WebGL 2 driver. Confirm independently that the browser uses the integrated GPU with acceleration (for example, inspect Chromium's GPU diagnostics locally). Corroborate the **actual adapter in use**, not merely an adapter listed by the OS. Use a large enough display at a fixed scale for 1280 x 720 CSS px and a 1280 x 720 drawing buffer, DPR 1. Keep the tab foreground, focused and unoccluded for every measured repeat. Run with normal motion and no power/quality changes. Close other graphics workloads. Do not override blocklists or substitute software acceleration to meet the gate.
3. Prepare a local JSON metadata file using the exact fields below. Replace the descriptions with observed facts. `rendererEvidence` is a **specific substring** of the independently confirmed unmasked integrated renderer, not just a vendor name. Mark thermals `unknown` if not measured. Keep private host details out of the file. Automated agreement is necessary, not proof of device identity.

```json
{
  "device": "laptop manufacturer and model",
  "cpu": "processor model",
  "ramGiB": 16,
  "os": "OS and version",
  "gpu": "integrated adapter model",
  "gpuKind": "integrated",
  "driver": "driver and version",
  "rendererEvidence": "specific model fragment from the actual renderer",
  "powerMode": "observed fixed power source and mode",
  "thermals": "unknown",
  "foregroundConfirmed": true
}
```

4. Run the same three cold contexts, warm-up and five returns per size, this time in a real headed browser without the SwiftShader flags:

```sh
umask 077
ulimit -c 0
npm run test:p04:model
npm run build:p04
node tools/p04/browser.mjs --headed --hardware-metadata device.json
```

5. Inspect the redacted JSON from `dist/p04-run/browser.json`, all three timed repeats at **each** size, the five settled returns, the local media result and the eye-level views. Preserve partial cases or failures. Before sharing, check the operator metadata for accidental identifying information. A separate review must reconcile the device evidence and results with the fixed gates. Even a qualifying named run would apply only to that laptop, driver, profile and local workload. Balanced, other hardware, general 20,000-film support and release deployment are separate decisions.

No server archives, raw browser profiles or core dumps are needed. The runner closes its listener, browser, contexts and private profile. An interrupted or incomplete closure is not a successful run.
