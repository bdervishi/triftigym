# Pictures of a film -> one file for the scroll film on our pages, plus its first picture.
# usage: python scroll.py <folder with NNNN.png> <out without ending> <width> <height> <first-last:step> [quality]
# Layout of the file: see lib/domain/scroll-pack.ts
import os, struct, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
src, out, w, h, rng = sys.argv[1:6]; q = sys.argv[6] if len(sys.argv) > 6 else "60"
span, step = rng.split(":"); first, last = map(int, span.split("-")); step = int(step); frames = list(range(first, last+1, step))
order = []
for stride in (16, 8, 4, 2, 1): order += [i for i in range(0, len(frames), stride) if i not in order]
with tempfile.TemporaryDirectory() as tmp:
    def shrink(i):
        p = f"{tmp}/{i}.webp"; subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-y", "-loglevel", "error", "-i", f"{src}/{frames[i]:04d}.png", "-vf", f"scale={w}:{h}:flags=lanczos,curves=all='0/0 .10/.075 .5/.53 1/1',unsharp=5:5:.35:3:3:0", "-c:v", "libwebp", "-quality", q, "-compression_level", "6", p], check=True)
        return open(p, "rb").read()
    with ThreadPoolExecutor(3) as pool: data = list(pool.map(shrink, range(len(frames))))
with open(out + ".bin", "wb") as f:
    f.write(struct.pack("<III", len(frames), first, step)); f.write(b"".join(struct.pack("<I", len(data[i])) for i in order)); f.write(b"".join(data[i] for i in order))
open(out + ".webp", "wb").write(data[0]); print(len(frames), "Bilder", round(os.path.getsize(out + ".bin")/1e6, 2), "MB")
