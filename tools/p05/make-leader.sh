#!/bin/sh
# Original review-only countdown and a quiet cue each second. No input footage.
# Pass a new output path; set FFMPEG to a verified binary or its lab wrapper.
set -eu
out=${1:?Pass a NEW output MP4 path.}
font=/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf
"${FFMPEG:-ffmpeg}" -hide_banner -loglevel error -nostdin -n \
  -f lavfi -i 'color=c=0x29352D:s=320x180:r=20:d=10' \
  -f lavfi -i 'sine=frequency=523:sample_rate=48000:duration=10' \
  -vf "drawbox=x=9:y=9:w=302:h=162:c=0xCFB37E:t=2,drawtext=fontfile=$font:text='LANTERN LANE':fontcolor=0xF4DFAC:fontsize=16:x=(w-tw)/2:y=31,drawtext=fontfile=$font:text='%{eif\\:10-floor(t)\\:d\\:2}':fontcolor=white:fontsize=58:x=(w-tw)/2:y=(h-th)/2,drawtext=fontfile=$font:text='ORIGINAL TEST LEADER':fontcolor=0xF4DFAC:fontsize=13:x=(w-tw)/2:y=141" \
  -af "volume='if(lt(mod(t,1),0.13),0.24,0)':eval=frame" \
  -threads 1 -c:v libx264 -profile:v baseline -pix_fmt yuv420p -crf 25 -g 20 -c:a aac -b:a 48k \
  -map_metadata -1 -movflags +faststart -shortest "$out"
