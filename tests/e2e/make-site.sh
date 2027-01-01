#!/bin/bash
# Makes a tiny test site of invented clips in the folder given as $1: a plain MP4, a WebM, plain and encrypted HLS, and DASH.
# Needs ffmpeg (only on the machine that runs the end to end test). Every clip is a generated test pattern with a tone.
set -euo pipefail
OUT="$1"; mkdir -p "$OUT/hls" "$OUT/hlsenc" "$OUT/dash"
F=(ffmpeg -hide_banner -loglevel error -y)
SRC=(-f lavfi -i "testsrc2=size=640x360:rate=25:duration=6" -f lavfi -i "sine=frequency=440:duration=6")
ENC=(-c:v libx264 -preset ultrafast -pix_fmt yuv420p -g 25 -c:a aac -b:a 64k)
"${F[@]}" "${SRC[@]}" "${ENC[@]}" -movflags +faststart "$OUT/clip.mp4"
"${F[@]}" "${SRC[@]}" -c:v libvpx-vp9 -b:v 400k -c:a libopus "$OUT/clip.webm"
"${F[@]}" "${SRC[@]}" "${ENC[@]}" -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_filename "$OUT/hls/s%d.ts" "$OUT/hls/index.m3u8"
printf '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360\nhls/index.m3u8\n' > "$OUT/master.m3u8"
head -c 16 /dev/urandom > "$OUT/hlsenc/key.bin"
printf 'key.bin\n%s\n' "$OUT/hlsenc/key.bin" > "$OUT/hlsenc/keyinfo"
"${F[@]}" "${SRC[@]}" "${ENC[@]}" -f hls -hls_time 2 -hls_playlist_type vod -hls_key_info_file "$OUT/hlsenc/keyinfo" -hls_segment_filename "$OUT/hlsenc/s%d.ts" "$OUT/hlsenc/index.m3u8"
"${F[@]}" "${SRC[@]}" -map 0:v -map 1:a "${ENC[@]}" -f dash -seg_duration 2 -use_template 1 -use_timeline 1 -init_seg_name 'init-$RepresentationID$.m4s' -media_seg_name 'chunk-$RepresentationID$-$Number%05d$.m4s' "$OUT/dash/manifest.mpd"
[ -n "${AVS_BIG:-}" ] && ffmpeg -hide_banner -loglevel error -y -f lavfi -i "testsrc2=size=1920x1080:rate=24:duration=${AVS_BIG_SECONDS:-40}" -f lavfi -i "sine=frequency=300:duration=${AVS_BIG_SECONDS:-40}" -c:v libx264 -preset ultrafast -b:v 20M -maxrate 20M -bufsize 40M -pix_fmt yuv420p -c:a aac "$OUT/big.mp4"
echo "made $(find "$OUT" -type f | wc -l) files"
