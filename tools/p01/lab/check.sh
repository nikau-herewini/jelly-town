#!/bin/sh
# Verify the disposable P01 server's isolation: PID, cmdline, loopback-only
# TCP listener, no UDP discovery, no SSDP multicast, and reachability.
# Prints PASS/FAIL lines only (no logs or credentials). Exit 0 if all pass.
set -u
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$SCRIPT_DIR/paths.sh"

fail=0
ok()  { echo "PASS: $1"; }
bad() { echo "FAIL: $1"; fail=1; }

# 1. PID and cmdline.
if [ -f "$LAB_PIDFILE" ] && PID=$(cat "$LAB_PIDFILE") && kill -0 "$PID" 2>/dev/null; then
  ok "server running (pid $PID)"
else
  bad "server not running"; exit 1
fi
if tr '\0' ' ' < "/proc/$PID/cmdline" 2>/dev/null | grep -q -- "--datadir $LAB_DATA"; then
  ok "cmdline uses lab datadir $LAB_DATA"
else
  bad "cmdline missing lab datadir"
fi

# 2. TCP: Jellyfin must listen on 127.0.0.1:$LAB_PORT only.
if grep -q "0100007F:$LAB_PORT_HEX" /proc/net/tcp 2>/dev/null; then
  ok "TCP loopback $LAB_HOST:$LAB_PORT listening"
else
  bad "$LAB_HOST:$LAB_PORT not listening"
fi
if grep -q "00000000:$LAB_PORT_HEX" /proc/net/tcp 2>/dev/null; then
  bad "bound to 0.0.0.0:$LAB_PORT (non-loopback)"
else
  ok "no 0.0.0.0:$LAB_PORT bind"
fi
if grep -q "$LAB_PORT_HEX" /proc/net/tcp6 2>/dev/null; then
  bad "IPv6 $LAB_PORT listener present"
else
  ok "no IPv6 $LAB_PORT listener"
fi

# 3. No UDP discovery (SSDP 1900 = 076C).
if awk 'NR>1 && $2 ~ /:076C$/ {found=1} END{exit !found}' /proc/net/udp /proc/net/udp6 2>/dev/null; then
  bad "UDP 1900 (SSDP) socket present"
else
  ok "no UDP SSDP socket"
fi

# 4. No SSDP multicast membership (239.255.255.250 = EFFFFFEA).
if grep -qi "EFFFFFEA" /proc/net/igmp /proc/net/mcfilter 2>/dev/null; then
  bad "SSDP multicast membership present"
else
  ok "no SSDP multicast membership"
fi

# 5. Reachability: loopback works, non-loopback refused.
if curl -sS -m 10 -o /dev/null -w '%{http_code}' "$LAB_BASE_URL/System/Info/Public" 2>/dev/null | grep -q 200; then
  ok "HTTP 200 on $LAB_BASE_URL/System/Info/Public"
else
  bad "no HTTP 200 on loopback"
fi
ETH=$(hostname -I 2>/dev/null | awk '{print $1}')
if [ -n "$ETH" ] && curl -sS -m 8 -o /dev/null "http://$ETH:$LAB_PORT/" 2>/dev/null; then
  bad "reachable on non-loopback $ETH:$LAB_PORT"
else
  ok "not reachable on non-loopback $ETH:$LAB_PORT"
fi

[ "$fail" -eq 0 ] && echo "ISOLATION OK" || echo "ISOLATION FAILED"
exit "$fail"
