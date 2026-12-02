# Reproduce P06 on disposable data

This is a compatibility experiment, **not an installer**. Do not point these tools at a personal server, system web directory, or real library. Only the Jellyfin server and static files are required for a direct installation. The nginx process is a stand-in for an existing reverse proxy, not a Jelly Town service.

## Build and fixture controls

Use the [tested revision and versions](RESULTS.md), Debian 12 amd64, `.node-version`, npm and Chromium (`P01_CHROMIUM` can select the binary). From the repository root:

```sh
umask 077
ulimit -c 0
npm ci
npm run typecheck
npm test
npm run build:client
npm run test:browser
npm run build:p06
```

The browser fixtures use a loopback preview and controlled responses. They exercise navigation, delayed responses, rejected role rechecks and both shortcut variants; they do not prove the official dashboard works. `dist/p06/` is the candidate build, not `dist/client/`, the repository or the entire `dist/` directory.

## Real installed matrix

Start with the private, initialized, **stopped** synthetic [P01 lab](../P01-jellyfin/REPRODUCE.md). On a new machine create the lab from scratch with the P01 recipe; do not rerun media/account provisioning in an existing lab. Keep `P01_LAB` set to the absolute private directory outside the checkout. The runtime uses Linux `/proc`, `prlimit`, `dpkg-deb`, curl, a writable private temp directory and free loopback ports 18798 and 18799. The original diagnostic server on 18796 must be down. The package cache needs the pinned Debian nginx DEB (downloaded and hash-checked on first use). No system package installation, root access, public proxy or service changes.

```sh
npm run build:p06
npm run test:p06:real -- official
```

1. The [web staging tool](../../../tools/p06/lab/README.md) verifies the server/web DEBs, extracts the stock web directory, inventories file **paths and bytes**, backs up the tree, builds a candidate and restores a separate verified stock copy. Under `official/` every stock path retains its original bytes. All stages live outside the repository. Use the command's **printed webdir**; rebuilt candidates can have digest-specific directory names.
2. The runner starts the matching backend on a fresh offline copy of the test database/config, not P01's writable state. Before credentials it checks the owned processes/listeners, loopback binding, server ID, version, name and completed wizard. It serves `/web/` directly; for `/family/web/` it sets Jellyfin's actual `BaseUrl` and proxies `/family/` without stripping the prefix.
3. For each path, sign a restricted reader into the **real stock UI** and open a known library. Keep that browser context, its normal HTTP cache and stock service-worker registration across the restart. Revisit the same `index.html` URL; do not clear the origin. Compare it with a new request-intercepted context at `/web/`. Exercise opt-in auth, reverified restore, details/Back/Forward/refresh, decoded poster, HLS frames and accepted reports, then sign out. Match fetched build resources against the installed files and MIME types. External browser traffic is blocked, not replaced by successful fixture responses. Inspect requests and app storage from before scripts run, and store counts after logout. The probes must not clear the stock profile.
4. Use another same-browser context for the Jelly Town admin and stock tab. Require the expected dashboard content and fresh privileged JSON under independent official authentication. Select the restricted title before switching Jelly Town to the limited account. Check the limited user's actual pages and absent shortcut, then reload the still-open official tab. Test direct official navigation and a denied privileged read in a **different** limited-only context.
5. Restart on the restored stock tree, compare semantic snapshots and sign in to the real stock library in a clean context. Also reopen the stock library from the stock-used candidate profile. Re-extract the **same** web package, test the stock UI, reapply the verified Jelly Town payload to that package and repeat the matrix. Stage selection rehearses replacement without installing a DEB over a system directory. This is not a `dpkg` transaction or database downgrade.

If and only if the nested official client fails its real gate, preserve that result first. Build `npm run build:p06:fallback`, then run `npm run test:p06:real -- fallback`. The alternate entry retains stock asset paths. A matching build, fixture or successful GET does not qualify it.

## Different-version trial and relocation control

Use new private seed workspaces on the synthetic lab, the P06 build and free loopback port 18802. A seed command verifies the older signed package pair, makes new credentials and writable media, and starts the **older binary on a new database**. Only a qualified, stopped seed may publish a handoff. See the [seed, backup and control procedures](../../../tools/p06/UPGRADE.md).

```sh
npm run build:p06
npm run test:p06:upgrade-seed:stable
npm run test:p06:upgrade:stable
```

The stable-path trial is **one-shot**. It hashes the offline backup and the original seed data, takes an exclusive consumption marker and starts 12.4 at the same `--datadir` and `--configdir` used by 12.2. It must never open the migrated state with 12.2. Compare the before digest, all three stock library IDs and the watched/progress sentinels; test the rebuilt 12.4 layout at both mounts and roll back **web files only**. Verify the offline backup again after shutdown. This does not exercise a server/database downgrade. An interrupted forward migration must not be blindly repeated.

```sh
npm run test:p06:upgrade-seed   # distinct, immutable seed
npm run test:p06:upgrade        # negative control: copies data to another absolute path
```

The second pair tests relocation **as well as** a version change. On the measured pair the strict comparison fails, even though playback and admin pass. Reproducing that failure is not a migration pass. Run the documented same-version relocation control to distinguish the effects. Do not discard missing library IDs from the oracle, or reuse incomplete staging as successful evidence.

## Inspect and close

- Preserve each private `p06-runtime/run-*/measurement.json`. The `latest-<layout>.json`, `upgrade-<layout>.json` and `stable-upgrade-<layout>.json` convenience copies can be replaced by later runs. Check the exit status, `interrupted`, **every** case, stage receipts, snapshot comparisons, blocked requests, frames, reports and storage counters. Absent cases are not passes.
- Use only reviewed aggregate fields for a public report. Do not upload the lab, archives, envelopes, browser profiles, screenshots, raw console output, decoded media, server configuration, or credentialed URLs. The [receipt/distribution hold](../../../tools/p06/lab/README.md#receipts-and-distribution-hold) applies even if all behavioral checks pass.
- The runner closes its browser and stops its owned proxy and backend. Check `/proc/net/tcp` and `/proc/net/tcp6` (or `ss -ltn`) for **no LISTEN** on 18796-18799 or 18802 after testing. Never stop an unrelated process to make a port available.
