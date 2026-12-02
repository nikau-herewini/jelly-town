#!/bin/sh
# Stop the disposable P01 Jellyfin server, but only if it is genuinely ours.
# Safe against stale PID files and PID reuse: verifies process ownership,
# cmdline/lab root, and loopback-listener socket ownership before signalling.
set -u
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$SCRIPT_DIR/paths.sh"

[ -f "$LAB_PIDFILE" ] || { echo "not running (no server.pid)"; exit 0; }

PID=$(cat "$LAB_PIDFILE" 2>/dev/null || true)
case "$PID" in
  ''|*[!0-9]*) echo "stale pidfile: not a valid pid; removed"; rm -f "$LAB_PIDFILE"; exit 0 ;;
esac

if [ ! -d "/proc/$PID" ]; then
  echo "stale pidfile: process $PID is gone; removed"
  rm -f "$LAB_PIDFILE"
  exit 0
fi

if [ "$(stat -c %u "/proc/$PID" 2>/dev/null || echo 0)" != "$(id -u)" ]; then
  echo "refusing: pid $PID is not owned by us; pidfile left in place" >&2
  exit 1
fi

CMD=$(tr '\0' ' ' < "/proc/$PID/cmdline" 2>/dev/null || true)
case "$CMD" in
  *"$LAB_ROOT"*jellyfin*)
    [ "$(readlink "/proc/$PID/exe" 2>/dev/null)" = "$LAB_SERVER_BIN" ] || fail 'lab executable mismatch' ;;
  *) echo "refusing: pid $PID is not the lab jellyfin (cmdline mismatch); pidfile left in place" >&2; exit 1 ;;
esac

# Socket ownership: the single loopback $LAB_PORT listener must belong to this pid.
owns=0
inode=$(awk -v ph="$LAB_PORT_HEX" 'NR>1 && $4=="0A" && $2==("0100007F:" ph) { print $10; exit }' /proc/net/tcp 2>/dev/null)
if [ -n "$inode" ]; then
  for fd in "/proc/$PID"/fd/*; do
    [ "$(readlink "$fd" 2>/dev/null || true)" = "socket:[$inode]" ] && { owns=1; break; }
  done
fi
if [ "$owns" = 1 ]; then
  echo "verified: pid $PID owns the loopback listener"
else
  fail "pid $PID does not own the loopback listener; nothing stopped"
fi

kill "$PID" 2>/dev/null || true
i=0
while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 30 ]; do sleep 1; i=$((i+1)); done
if kill -0 "$PID" 2>/dev/null; then
  fail "pid $PID still present; check its identity and state before further action"
else
  echo "stopped pid $PID"
fi
rm -f "$LAB_PIDFILE"
