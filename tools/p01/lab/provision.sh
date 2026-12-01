#!/bin/sh
# Provision the disposable P01 lab: verify signed repos, download pinned
# packages, verify payload hashes, extract without root, and write the
# loopback-only / no-discovery network config. Idempotent and bounded.
#
# No credentials. Logs are not printed to stdout. Does not start the server;
# use start.sh for that.
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$SCRIPT_DIR/paths.sh"

JF_BASE=https://repo.jellyfin.org/debian
DB_BASE=https://deb.debian.org/debian
MANIFEST="$SCRIPT_DIR/manifest.txt"
JF_KEY_URL=https://repo.jellyfin.org/jellyfin_team.gpg.key
DB_KEY_URL=https://ftp-master.debian.org/keys/archive-key-12.asc

mkdir -p "$LAB_DOWNLOAD" "$LAB_VERIFY" "$LAB_SYSROOT" "$LAB_CONFIG"

# --- helpers -----------------------------------------------------------------
dearmor() {
  # $1 armored key file, $2 output binary keyring (strips indentation safely)
  awk 'BEGIN{n=0}
       { line=$0; sub(/^[[:space:]]+/,"",line) }
       line ~ /^-----BEGIN PGP/{n=1; next}
       line ~ /^-----END PGP/{n=0; next}
       n==1 && line !~ /^=/{ print line }' "$1" | base64 -d > "$2"
}

section_hash() {
  # $1 = signed Release file, $2 = section name, $3 = target path line
  awk -v sec="$2" -v tgt="$3" '
    $0 == sec ":" { insec=1; next }
    insec && /^[A-Za-z0-9]+:$/ { insec=0 }
    insec && $0 ~ tgt "$" { print $1 }' "$1"
}

# --- 1. verify repository signatures ----------------------------------------
cd "$LAB_DOWNLOAD"
echo "== verify Jellyfin repository signature =="
curl -fsSL -m 60 -o jellyfin_team.gpg.key "$JF_KEY_URL"
curl -fsSL -m 60 -o jf-InRelease "$JF_BASE/dists/bookworm/InRelease"
dearmor jellyfin_team.gpg.key "$LAB_VERIFY/jf.keyring"
gpgv --keyring "$LAB_VERIFY/jf.keyring" --status-fd 1 jf-InRelease 2>/dev/null \
  | grep -q "VALIDSIG 4918AABC486CA052358D778D49023CD01DE21A7B" \
  && echo "PASS: jellyfin InRelease signature" || { echo "FAIL: jellyfin signature" >&2; exit 1; }

echo "== verify Debian repository signature =="
curl -fsSL -m 60 -o db-archive-key-12.asc "$DB_KEY_URL"
curl -fsSL -m 60 -o db-InRelease "$DB_BASE/dists/bookworm/InRelease"
dearmor db-archive-key-12.asc "$LAB_VERIFY/db.keyring"
gpgv --keyring "$LAB_VERIFY/db.keyring" --status-fd 1 db-InRelease 2>/dev/null \
  | grep -q "VALIDSIG 4CB50190207B4758A3F73A796ED0E7B82643E131" \
  && echo "PASS: debian InRelease signature" || { echo "FAIL: debian signature" >&2; exit 1; }

# --- 2. download and verify package indexes ----------------------------------
echo "== verify package indexes =="
curl -fsSL -m 120 -o jf-Packages.gz "$JF_BASE/dists/bookworm/main/binary-amd64/Packages.gz"
curl -fsSL -m 120 -o db-Packages.gz "$DB_BASE/dists/bookworm/main/binary-amd64/Packages.gz"

awk 'BEGIN{s=0} /^-----BEGIN PGP SIGNATURE-----/{s=1} s==0{print}' jf-InRelease > "$LAB_VERIFY/jf-Release"
awk 'BEGIN{s=0} /^-----BEGIN PGP SIGNATURE-----/{s=1} s==0{print}' db-InRelease > "$LAB_VERIFY/db-Release"

JF_PKG_HASH=$(section_hash "$LAB_VERIFY/jf-Release" SHA256 "main/binary-amd64/Packages.gz")
DB_PKG_HASH=$(section_hash "$LAB_VERIFY/db-Release" SHA256 "main/binary-amd64/Packages.gz")

printf '%s  %s\n' "$JF_PKG_HASH" "jf-Packages.gz" | sha256sum -c - >/dev/null && echo "PASS: jellyfin Packages.gz hash" || { echo "FAIL: jellyfin Packages.gz" >&2; exit 1; }
printf '%s  %s\n' "$DB_PKG_HASH" "db-Packages.gz" | sha256sum -c - >/dev/null && echo "PASS: debian Packages.gz hash" || { echo "FAIL: debian Packages.gz" >&2; exit 1; }

gzip -dc jf-Packages.gz > "$LAB_VERIFY/jf-Packages"
gzip -dc db-Packages.gz > "$LAB_VERIFY/db-Packages"

# --- 3. download pinned .debs and verify payload hashes ----------------------
echo "== download and verify pinned packages =="
idx_for() { # $1 source -> path to Packages index
  [ "$1" = jellyfin ] && echo "$LAB_VERIFY/jf-Packages" || echo "$LAB_VERIFY/db-Packages"
}

index_sha_for_filename() {
  # $1 = index file, $2 = basename ; prints SHA256 from the matching paragraph
  awk -v f="$2" '
    /^$/ { fn=""; }
    /^Filename:/ { fn=$2 }
    /^SHA256:/ && fn!="" && basename(fn)==f { print $2; exit }
    function basename(p){ n=split(p,a,"/"); return a[n] }
  ' "$1"
}

index_path_for_filename() {
  # $1 = index file, $2 = basename ; prints the full Filename (pool path)
  awk -v f="$2" '
    /^Filename:/ && basename($2)==f { print $2; exit }
    function basename(p){ n=split(p,a,"/"); return a[n] }
  ' "$1"
}

while read -r src pkg ver file want; do
  case "$src" in ''|\#*) continue ;; esac
  idx=$(idx_for "$src")
  got=$(index_sha_for_filename "$idx" "$file")
  [ -n "$got" ] || { echo "FAIL: $file not in signed index" >&2; exit 1; }
  [ "$got" = "$want" ] || { echo "FAIL: manifest/index hash mismatch for $file" >&2; exit 1; }
  base=$JF_BASE; [ "$src" = debian ] && base=$DB_BASE
  rel=$(index_path_for_filename "$idx" "$file")
  [ -n "$rel" ] || { echo "FAIL: $file not in signed index" >&2; exit 1; }
  curl -fsSL -m 300 -o "$file" "$base/$rel"
  printf '%s  %s\n' "$want" "$file" | sha256sum -c - >/dev/null && echo "PASS: $file" || { echo "FAIL: $file hash" >&2; exit 1; }
done < "$MANIFEST"

# --- 4. extract only the manifest-verified packages, without root --------------
echo "== extract manifest-verified packages (no root) =="
while read -r src pkg ver file want; do
  case "$src" in ''|\#*) continue ;; esac
  dpkg-deb -x "$LAB_DOWNLOAD/$file" "$LAB_SYSROOT"
done < "$MANIFEST"
echo "PASS: extraction"

# --- 5. write loopback-only / no-discovery network config --------------------
cp "$SCRIPT_DIR/config/network.xml" "$LAB_CONFIG/network.xml"
echo "PASS: wrote $LAB_CONFIG/network.xml"

echo
echo "Provisioned. Next: $SCRIPT_DIR/start.sh then $SCRIPT_DIR/check.sh"
