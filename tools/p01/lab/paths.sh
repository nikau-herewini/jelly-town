#!/bin/sh
# Derived paths and protocol constants for the disposable P01 lab.
#
# Requires before sourcing:
#   P01_LAB     an existing private disposable lab root, created by the caller:
#                 export P01_LAB="$(mktemp -d /tmp/jt-p01.XXXXXX)"; chmod 700 "$P01_LAB"
#   SCRIPT_DIR  this script's directory (all callers set it).
#
# Validation on source: P01_LAB must be absolute, an existing directory,
# owned by the current user, mode 0700, named like jt-p01.<random>, and
# outside this repository checkout. Fail fast otherwise.

if [ -z "${P01_LAB:-}" ]; then
  echo "error: P01_LAB is not set" >&2
  echo '  export P01_LAB="$(mktemp -d /tmp/jt-p01.XXXXXX)"; chmod 700 "$P01_LAB"' >&2
  exit 1
fi

fail() { echo "error: $1" >&2; exit 1; }

LAB_ROOT=$(readlink -f "$P01_LAB" 2>/dev/null || echo "$P01_LAB")

[ -d "$LAB_ROOT" ] || fail "P01_LAB is not a directory: $LAB_ROOT"
[ "$(stat -c %u "$LAB_ROOT" 2>/dev/null)" = "$(id -u)" ] || fail "lab is not owned by you: $LAB_ROOT"
[ "$(stat -c %a "$LAB_ROOT" 2>/dev/null)" = "700" ] || fail "lab must be mode 0700: $LAB_ROOT"
case "$(basename "$LAB_ROOT")" in
  jt-p01.[A-Za-z0-9_]*) : ;;
  *) fail "lab dir name must look like jt-p01.<random> (use mktemp -d /tmp/jt-p01.XXXXXX)" ;;
esac

CHECKOUT=$(CDPATH= cd -- "$SCRIPT_DIR/../../.." && pwd -P)
case "$LAB_ROOT" in
  "$CHECKOUT"|"$CHECKOUT"/*) fail "lab must be outside the checkout: $LAB_ROOT" ;;
esac

# P01 protocol constants (loopback-only lab).
LAB_HOST=127.0.0.1
LAB_PORT=18796
LAB_PORT_HEX=496C
LAB_BASE_URL="http://$LAB_HOST:$LAB_PORT"

# Derived paths.
LAB_DOWNLOAD="$LAB_ROOT/download"
LAB_VERIFY="$LAB_ROOT/verify"
LAB_SYSROOT="$LAB_ROOT/sysroot"
LAB_SERVER_BIN="$LAB_SYSROOT/usr/lib/jellyfin/bin/jellyfin"
LAB_WEBROOT="$LAB_SYSROOT/usr/share/jellyfin/web"
LAB_FFMPEG="$LAB_SYSROOT/usr/lib/jellyfin-ffmpeg/ffmpeg"
LAB_FFPROBE="$LAB_SYSROOT/usr/lib/jellyfin-ffmpeg/ffprobe"
LAB_CONFIG="$LAB_ROOT/config"
LAB_DATA="$LAB_ROOT/data"
LAB_CACHE="$LAB_ROOT/cache"
LAB_LOG="$LAB_ROOT/log"
LAB_MEDIA="$LAB_ROOT/media"
LAB_RUN="$LAB_ROOT/run"
LAB_PIDFILE="$LAB_ROOT/server.pid"
