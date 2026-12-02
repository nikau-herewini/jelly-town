# P01 disposable lab (server + encoder qualification)

Provision and run a disposable, unmodified Jellyfin 12.4 installation for the
P01 connectivity experiment, loopback-only, with a verified transcoder. This is
server/encoder qualification only. Accounts, libraries, and fixtures are
provisioned separately (not by these shell scripts). For the complete client, fixture and measurement sequence, use the [P01 reproduction recipe](../../../docs/validation/P01-jellyfin/REPRODUCE.md).

All runtime state lives in a private lab directory you create with `mktemp`.
No root, no global installation, no existing Jellyfin server.

## Exact reproduction recipe

Prerequisites: Debian 12 (bookworm) amd64 or a compatible amd64 Linux with
`curl`, `gpgv`, `dpkg-deb`, `gzip`, `awk`, `sha256sum`, `base64`, `readlink`,
`stat`, and network access to `repo.jellyfin.org` and `deb.debian.org`. No root.

```sh
cd tools/p01/lab
export P01_LAB="$(mktemp -d /tmp/jt-p01.XXXXXX)"
chmod 700 "$P01_LAB"

./provision.sh   # verify repo signatures, verify package indexes, download
                 # pinned packages, verify payload hashes, extract (no root),
                 # write loopback-only/no-discovery config
./start.sh &     # start the server on 127.0.0.1:18796, write server.pid
                 # wait until the new server is listening before running check.sh
./check.sh       # PASS/FAIL isolation report (listeners, reachability)
./stop.sh        # safe stop (verifies pid/cmdline/socket ownership first)
```

Server URL while running: `http://127.0.0.1:18796`.

Run the pinned ffmpeg/ffprobe:

```sh
./ffmpeg.sh -version
./ffprobe.sh -version
```

Verify a software encode with a synthetic input (no fixtures):

```sh
./ffmpeg.sh -hide_banner -loglevel error \
  -f lavfi -i "testsrc2=size=320x240:rate=25" \
  -f lavfi -i "sine=frequency=440:sample_rate=48000" \
  -t 3 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -y "$P01_LAB/run/synth.mp4"
./ffprobe.sh -hide_banner -loglevel error -select_streams v:0 \
  -show_entries stream=codec_name -of csv=p=0 "$P01_LAB/run/synth.mp4"   # expect h264
```

## What provision.sh verifies

- Jellyfin and Debian `InRelease` signatures with `gpgv` against the official
  signing keys, pinned by full fingerprint:
  - Jellyfin `4918AABC486CA052358D778D49023CD01DE21A7B`
  - Debian 12 `4CB50190207B4758A3F73A796ED0E7B82643E131`
- Package index (Packages.gz) sha256 against the signed `InRelease`.
- Every `.deb` payload sha256 against the signed package index and `manifest.txt`.
- Extraction with `dpkg-deb -x` only (no `dpkg -i`, no root, no `apt`).

## What is installed (pinned)

- `jellyfin-server` `12.4+deb12` (self-contained .NET, reports
  `Jellyfin.Server 12.4.0.0`)
- `jellyfin-web` `12.4+deb12` (stock web client)
- `jellyfin-ffmpeg8` `8.1.3-2-bookworm` (reports `ffmpeg 8.1.3-Jellyfin`)
- Debian bookworm amd64 runtime dependencies, pinned in `manifest.txt`

## Lab layout (all under `$P01_LAB`)

| Path | Purpose |
| --- | --- |
| `$P01_LAB/sysroot/usr/lib/jellyfin/bin/jellyfin` | server binary |
| `$P01_LAB/sysroot/usr/share/jellyfin/web` | stock webroot |
| `$P01_LAB/sysroot/usr/lib/jellyfin-ffmpeg/{ffmpeg,ffprobe}` | transcoder |
| `$P01_LAB/{config,data,cache,log,media}` | server runtime |
| `$P01_LAB/server.pid` | PID file (written only after start) |

## Isolation

`config/network.xml` sets `InternalHttpPort=18796`, `EnableRemoteAccess=false`,
`AutoDiscovery=false`, `EnableUPnP=false`, and `LocalNetworkAddresses` to
`127.0.0.1` and `::1` (this is what actually constrains Kestrel's bind, not
`EnableRemoteAccess` alone). `check.sh` confirms a loopback-only TCP listener,
no UDP SSDP socket, and no SSDP multicast membership.

## Files

- `paths.sh` - requires/validates `P01_LAB`, derives all paths
- `manifest.txt` - pinned packages with sha256
- `config/network.xml` - loopback-only, no-discovery config template
- `provision.sh`, `start.sh`, `stop.sh`, `check.sh`
- `ffmpeg.sh`, `ffprobe.sh` - pinned binary wrappers

## Limitations

- amd64 only; single-machine loopback lab. No HTTPS, no hardware encode test,
  no browser/client work here.
- The pinned Debian point-release `.deb` files may be superseded in
  bookworm; `provision.sh` fails loudly (hash/index mismatch) rather than
  silently substituting a different version. Bump the affected line in
  `manifest.txt` if that happens.
- `stop.sh` verifies process ownership, cmdline/lab root, and socket ownership
  before signalling, and refuses to kill anything that is not the lab server.
