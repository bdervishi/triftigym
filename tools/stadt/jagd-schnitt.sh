#!/bin/sh
# Scenes of the game + titles + sound = three reels that differ only in the first 1.8 seconds.
# usage: sh jagd-schnitt.sh <folder with scenes of film.cjs --buch=jagd> <out folder> [a b c]
set -e
here=$(cd "$(dirname "$0")" && pwd); shots=$1; out=$2; shift 2; mkdir -p "$out"; ff=${FFMPEG:-ffmpeg}; py=${PYTHON:-python3}
[ -f "$out/a/0485.jpg" ] || node "$here/jagd-text.cjs" "$shots" "$out/a" a
for v in ${*:-a b c}; do
  d="$out/$v"; [ "$v" = a ] || { node "$here/jagd-text.cjs" "$shots" "$d" "$v"; for i in $(seq 54 485); do n=$(printf %04d "$i"); ln -sf "$(cd "$out/a" && pwd)/$n.jpg" "$d/$n.jpg"; done; }
  node "$here/jagd-klang.cjs" "$d/takt.json" "$d/klang.wav"; "$py" "$here/jagd-ton.py" "$d/takt.json" "$d/klang.wav" "$d/ton.wav"
  # measured first, then brought to -14 LUFS with peaks under -1 dB
  m=$("$ff" -hide_banner -nostats -i "$d/ton.wav" -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p'); g() { echo "$m" | sed -n "s/.*\"$1\" : \"\([^\"]*\)\".*/\1/p"; }
  "$ff" -y -loglevel error -framerate 30 -i "$d/%04d.jpg" -i "$d/ton.wav" -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=48000" \
    -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf "${CRF:-18}" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -t 16.2 -movflags +faststart "$out/fadenjagd-$v.mp4"; echo "FILM $out/fadenjagd-$v.mp4"
done
