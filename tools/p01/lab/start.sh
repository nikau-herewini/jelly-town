#!/bin/sh
# Start the disposable P01 Jellyfin server (loopback only).
# Writes the server PID to server.pid. Logs stay in $LAB_LOG, never on stdout.
set -eu
ulimit -c 0   # never write core dumps into the checkout
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$SCRIPT_DIR/paths.sh"

# Refuse to double-start; clear a stale pidfile.
if [ -f "$LAB_PIDFILE" ]; then
  PID=$(cat "$LAB_PIDFILE" 2>/dev/null || true)
  if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
    echo "error: server already running (pid $PID)" >&2; exit 1
  fi
  rm -f "$LAB_PIDFILE"
fi

mkdir -p "$LAB_CONFIG" "$LAB_DATA" "$LAB_CACHE" "$LAB_LOG" "$LAB_MEDIA" "$LAB_RUN" \
         "$LAB_ROOT/home" "$LAB_ROOT/tmp/.net"

export HOME="$LAB_ROOT/home"
export TMPDIR="$LAB_ROOT/tmp"
export DOTNET_BUNDLE_EXTRACT_BASE_DIR="$LAB_ROOT/tmp/.net"
export LD_LIBRARY_PATH="$LAB_SYSROOT/usr/lib/jellyfin-ffmpeg/lib:$LAB_SYSROOT/usr/lib/x86_64-linux-gnu"

# Bind loopback-only and disable discovery via pre-written config/network.xml.
"$LAB_SERVER_BIN" \
  --datadir "$LAB_DATA" \
  --configdir "$LAB_CONFIG" \
  --logdir "$LAB_LOG" \
  --cachedir "$LAB_CACHE" \
  --webdir "$LAB_WEBROOT" \
  --ffmpeg "$LAB_FFMPEG" \
  --service \
  > "$LAB_LOG/server.console.log" 2>&1 &
PID=$!
echo "$PID" > "$LAB_PIDFILE"
wait "$PID"
