#!/bin/sh
# Shots + titles + sound = reel. usage: sh schnitt.sh <folder with one folder of pictures per shot> <out.mp4>
set -e
here=$(cd "$(dirname "$0")" && pwd); shots=$1; out=$2; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
node "$here/film-text.cjs" "$tmp/text"; "${PYTHON:-python3}" "$here/../filme/ton.py" stadt "$tmp/ton.wav" "$tmp/text/takt.json"
# Only as many pictures of every shot as film.json asks for, one after the other.
node -e 'const f=require(process.argv[1]+"/film.json"),p=require("path");for(const n of f.film)for(let i=0;i<Math.round(f.bilder[n].sekunden*30);i++)console.log(`file ${p.resolve(process.argv[2],n,String(i).padStart(4,"0")+".jpg")}\nduration ${1/30}`)' "$here" "$shots" > "$tmp/liste.txt"
"${FFMPEG:-ffmpeg}" -y -loglevel error -f concat -safe 0 -i "$tmp/liste.txt" -framerate 30 -pattern_type glob -i "$tmp/text/*.png" -i "$tmp/ton.wav" \
  -filter_complex "[0:v]fps=30,format=gbrp[a];[a][1:v]overlay=format=gbrp,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]" -map "[v]" -map 2:a \
  -c:v libx264 -preset slow -crf "${CRF:-18}" -r 30 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 160k -shortest -movflags +faststart "$out"
echo "FILM $out"
