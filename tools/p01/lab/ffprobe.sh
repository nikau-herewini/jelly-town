#!/bin/sh
# Run the pinned jellyfin-ffmpeg8 ffprobe. Usage: ffprobe.sh [args...]
set -eu
ulimit -c 0
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
. "$SCRIPT_DIR/paths.sh"
export LD_LIBRARY_PATH="$LAB_SYSROOT/usr/lib/jellyfin-ffmpeg/lib:$LAB_SYSROOT/usr/lib/x86_64-linux-gnu"
exec "$LAB_FFPROBE" "$@"
