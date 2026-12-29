# usage: helden-zuschnitt.py <renders> <public/helden> <lib/portal/hero-boxes.json>
# Trims the renders of helden.py to small webp files and writes where each piece sits, in percent of its picture.
import json, os, re, sys
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT, BOXES = sys.argv[1:4]; result = {}
def save(im, path, q=86): os.makedirs(os.path.dirname(path), exist_ok=True); im.save(path, quality=q, alpha_quality=88, method=6)
def trim(im, W, H, x, y):  # drop the empty rim
    l, t, r, b = im.getchannel("A").point(lambda v: 255 if v > 6 else 0).getbbox(); return im.crop((l, t, r, b)), [round(v, 2) for v in ((x+l)/W*100, (y+t)/H*100, (r-l)/W*100, (b-t)/H*100)]
def boxes(kind): return {n: [float(v)/100 for v in b.split(",")] for n, b in re.findall(r"BOX (\S+) \[(.*?)\]", open(f"{SRC}/{kind}.log").read())}
load = lambda kind, n: Image.open(f"{SRC}/{kind}/{n}.png").convert("RGBA")
bar = load("hantel", "stange"); W, H = bar.size; save(bar, f"{OUT}/hantel/stange.webp"); result["hantel"] = {}
for n, (l, t, w, h) in boxes("hantel").items(): im, box = trim(load("hantel", n), W, H, round(l*W), round(t*H)); save(im, f"{OUT}/hantel/{n}.webp"); result["hantel"][n] = box
for kind in ("studio", "hoch"):
    room = load(kind, "raum"); W, H = room.size; save(room, f"{OUT}/{kind}/raum.webp"); B = np.asarray(room).astype(int); result[kind] = {}
    for n, (l, t, w, h) in boxes(kind).items():
        im = load(kind, n); pw, ph = im.size; A = np.asarray(im).astype(int); best = None
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                x, y = round(l*W)+dx, round(t*H)+dy
                if x < 0 or y < 0 or x+pw > W or y+ph > H: continue
                e = np.abs(A-B[y:y+ph, x:x+pw]).sum(2); e = np.sort(e.ravel())[:e.size//2].mean()
                if best is None or e < best[0]: best = (e, x, y)
        _, x, y = best; d = np.abs(A-B[y:y+ph, x:x+pw]).sum(2); m = np.asarray(Image.fromarray(np.clip((d-16)*8, 0, 255).astype("uint8")).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.1)))
        im.putalpha(Image.fromarray(np.minimum(m, A[:, :, 3]).astype("uint8"))); im, box = trim(im, W, H, x, y); save(im, f"{OUT}/{kind}/{n}.webp"); result[kind][n] = box
for kind in ("haus", "kamera"):
    for f in sorted(os.listdir(f"{SRC}/{kind}")): save(load(kind, f[:-4]), f"{OUT}/{kind}/{f[:-4]}.webp")
json.dump(result, open(BOXES, "w"), separators=(",", ":")); print({k: len(v) for k, v in result.items()})
