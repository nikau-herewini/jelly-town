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

## Relocation control: 12.2 to 12.2

1. Use a stopped default-mode seed and keep it offline. Read its private `handoff.json` for the seed directory and baseline. Copy `config/` and `data/` into a new private directory. Keep the referenced seed `media/` available at the existing path.
2. Start the seed's verified 12.2 binary and matching stock web against the **copy**. Use the copy's `--configdir` and `--datadir`, fresh private `--cachedir` and `--logdir`, and only `127.0.0.1:18802`. Verify the child owns that exact listener, its executable and command line match, and the public endpoint reports version 12.2.0, the seed identity, and a completed wizard before sending credentials.
3. Run `snapshot` from `tools/p06/control.mjs` with the copy's qualified listener and the private seed accounts. Compare the digest to the handoff. Inspect `/Library/VirtualFolders` with the temporary admin session to count missing `ItemId` fields. Report only aggregates. Sign out and stop the child cleanly.

In the relocation control, all three `ItemId` fields were omitted even on the same 12.2 binary. The database retained those folder IDs and the original data-directory paths. The same omission appeared on a separate relocated copy started with 12.4. Accounts, title scopes, media IDs, and the watched/progress sentinel survived. A private diagnostic restored the handoff digest by filling only those three fields in memory; this was not an accepted normalization. Missing library IDs can affect clients, so the strict comparison remained failed.

## Stable-path forward upgrade seed

```sh
npm run test:p06:upgrade-seed:stable
```

The stable mode creates a separate seed under `$P01_LAB/p06-upgrade-stable` and leaves the default seed untouched. It requires both the 12.2 stock library and the standalone candidate smoke to pass. After the server stops, the command copies `config/` and `data/` to `backup12.2/` within the seed and verifies the relative names and file bytes with `stateInventory` from `tools/p06/offline-backup.mjs`.

The private stable `handoff.json` adds `purpose: "one-shot-forward-upgrade"` and `offlineBackup: {sha256, files}`. The digest covers the `config/` and `data/` trees together, and the count includes only regular files. It excludes the separate `accounts.json`, fixture media and logs. The backed-up database still contains private authentication and server state. Never publish it.

Only the stable seed's original `config/` and `data/` are intended for a single forward migration. Before starting the matched 12.4 server and stock web package, the consumer must verify the offline backup against the live directories and claim the private handoff exclusively. Use separate paths for logs and cache. Never start 12.2 on the consumed state or use the backup as a runtime. Do not touch the default relocation seed.

A stable seed does not by itself demonstrate a successful migration. Compare the strict semantic baseline on 12.4 before any candidate test. A same-pin re-extraction does not count as a version upgrade.
