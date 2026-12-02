# P06 real version-transition seed

From the checkout, use the project Node version, the private synthetic P01 lab, and the P06 candidate build. The seed needs Debian-compatible amd64 Linux, `/proc`, `curl`, `gpgv`, `dpkg-deb`, `prlimit`, and Chromium. Use `P01_CHROMIUM` to specify a Chromium executable when necessary.

```sh
npm run build:p06
npm run test:p06:upgrade-seed
```

The command reads the signed P01 Bookworm index using either P01 cache naming scheme. It verifies that the signature matches the pinned Jellyfin key and that the index and exact `12.2+deb12` server and web packages match their signed hashes. It downloads missing packages over HTTPS. It extracts the packages as an unprivileged user and does not install them or run package scripts. The P01 FFmpeg library paths apply to FFmpeg and ffprobe only, not to the 12.2 server.

Every attempt uses a new owner-only directory below `$P01_LAB/p06-upgrade`. The 12.2 server uses only that attempt's writable state and the fixed `127.0.0.1:18802` listener. The synthetic fixtures are independent copies. The seed uses local media and artwork, disables discovery, and sends outbound runtime HTTP(S) to an unusable proxy. Browser probes are confined to the qualified origin.

The command checks the real stock library in Chromium. The candidate check is a root-only smoke of the app payload: sign-in, the limited library, details, and logout. This is not a full mixed-tree, dashboard, prefix, playback, or 12.2 compatibility claim. Reader A has one watched fixture and a separate 102-second progress sentinel. These are set with normal Jellyfin media operations and checked again after a clean restart. The P06 semantic snapshot includes both sentinels in its digest.

A successful command stops the 12.2 server before writing private `handoff.json` under `$P01_LAB/p06-upgrade`. It names the seed and its before snapshot. The seed's `accounts.json` is private. A candidate smoke failure is recorded as `candidateVerified: false`; a stock, seed, or shutdown failure must not publish a handoff. Failed attempts are retained, and a completed handoff is never replaced by this command.

For the upgrade, keep the seed offline. Copy its `config/` and `data/` into a new private runtime and use only the matching 12.4 binary and stock web package at first start. Keep the referenced seed `media/` paths available because Jellyfin uses absolute library locations. Compare the new snapshot with the private before snapshot. The seed itself is not evidence of a successful upgrade. Same-pin re-extraction also does not count as an upgrade.
