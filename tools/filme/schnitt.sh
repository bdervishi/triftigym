#!/bin/sh
# Pictures + titles + sound = film. usage: [WEB=1] sh schnitt.sh <film> <folder with NNNN.png> <out.mp4> [every nth picture]
# WEB=1 makes the smaller version for our own pages, with an end card that stays true.
set -e
here=$(cd "$(dirname "$0")" && pwd); film=$1; frames=$2; out=$3; n=${4:-1}; crf=${CRF:-19}; [ -z "$WEB" ] || crf=${CRF:-25}; export WEB; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
last=$(ls "$frames" | grep -E '^[0-9]{4}\.png$' | tail -1 | cut -c1-4 | sed 's/^0*//')
node "$here/text.cjs" "$film" "$tmp/text" "0-$last:$n"; "${PYTHON:-python3}" "$here/ton.py" "$film" "$tmp/ton.wav"
"${FFMPEG:-ffmpeg}" -y -loglevel error -framerate "24/$n" -pattern_type glob -i "$frames/*.png" -framerate "24/$n" -pattern_type glob -i "$tmp/text/*.png" -i "$tmp/ton.wav" \
  -filter_complex "[0:v]format=gbrp,scale=1080:1920:flags=lanczos,curves=all='0/0 .10/.075 .5/.53 1/1',unsharp=5:5:.35:3:3:0,format=gbrp[a];[a][1:v]overlay=format=gbrp,scale=${WEB:+720:1280:}out_color_matrix=bt709:out_range=tv,format=yuv420p[v]" -map "[v]" -map 2:a \
  -c:v libx264 -preset slow -crf "$crf" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 160k -shortest -movflags +faststart "$out"
echo "FILM $out"
