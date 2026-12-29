# cut each figure out of its render: keep only what differs from the empty picture
# usage: ausschneiden.py <renders> <public/szenen/kamera> <render log>
import re, sys, json
import numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]; log = open(sys.argv[3]).read()
base = Image.open(f"{src}/leer.png").convert("RGB"); W, H = base.size; base.save(f"{out}/leer.webp", quality=84); B = np.asarray(base).astype(int); boxes = {}
for n, b in re.findall(r"BOX (\w+) \[(.*?)\]", log):
    l, t, w, h = [float(v)/100 for v in b.split(",")]; im = Image.open(f"{src}/{n}.png").convert("RGB"); pw, ph = im.size; best = None
    A = np.asarray(im).astype(int)
    for dx in range(-2, 3):  # the crop is rounded to whole pixels: find its exact place
        for dy in range(-2, 3):
            x, y = round(l*W)+dx, round(t*H)+dy
            if x < 0 or y < 0 or x+pw > W or y+ph > H: continue
            e = np.median(np.abs(A - B[y:y+ph, x:x+pw]).sum(2)) + np.abs(A[:6] - B[y:y+6, x:x+pw]).mean()
            if best is None or e < best[0]: best = (e, x, y)
    _, x, y = best; d = np.abs(A - B[y:y+ph, x:x+pw]).sum(2); m = Image.fromarray(np.clip((d-14)*9, 0, 255).astype("uint8")).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.6))
    im.putalpha(m); im.save(f"{out}/{n}.webp", quality=84, alpha_quality=80); boxes[n] = [round(v, 2) for v in (x/W*100, y/H*100, pw/W*100, ph/H*100)]
print(json.dumps(boxes))
