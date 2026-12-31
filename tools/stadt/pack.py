"""Packs one street for the browser: houses, terrain, kerbs, roof heights and the walker, all in one gzip file."""
import gzip, json, sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from walker import walker
from auto import mesh as car
OUT = sys.argv[1] if len(sys.argv) > 1 else "strasse-2.bin"
X0, Y0, SIZE = 34, 474, 512            # window in metres, local to LV95 2682000 / 1247000
d = np.load("mesh.npz"); T, K = d["T"], d["K"]
v = np.fromfile("web/haus.bin", np.float32).reshape(-1, 12); tri = v.reshape(-1, 3, 12)
centre = tri[:, :, [0, 2]].mean(1); keep = np.linalg.norm(centre - [272, -745], axis=1) < 300
v = tri[keep].reshape(-1, 12); print("Dreiecke", len(v) // 3)
cx, cz = X0 + SIZE / 2, -(Y0 + SIZE / 2)
cm = lambda a, t: np.clip(np.round(a * 100), np.iinfo(t).min, np.iinfo(t).max).astype(t)
pos = np.stack([cm(v[:, 0] - cx, np.int16), cm(v[:, 1], np.int16), cm(v[:, 2] - cz, np.int16)], 1)
n = v[:, 3:6]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
face = np.concatenate([np.round(n * 127).astype(np.int8).view(np.uint8), (np.round(v[:, 10] * 127).astype(np.uint8) | (v[:, 11] > .5).astype(np.uint8) << 7)[:, None]], 1)
wall = np.stack([cm(v[:, 6], np.uint16), cm(v[:, 7], np.uint16), cm(v[:, 8] + 50, np.uint16), cm(v[:, 9], np.uint16)], 1)

alti = np.array(Image.open("alti.tif")).astype(float) - 400
g = np.arange(257) * 2.0; yy, xx = np.meshgrid(Y0 + SIZE - g, X0 + g, indexing="ij")          # row 0 = north
ground = nd.map_coordinates(alti, [(1000 - yy) / 2 - .5, xx / 2 - .5], order=1, mode="nearest"); ground = nd.gaussian_filter(ground, .6)

S = 4; N = SIZE * S; px = lambda p: ((p[0] - X0) * S, (Y0 + SIZE - p[1]) * S)
def raster(polys):
    im = Image.new("L", (N, N)); dr = ImageDraw.Draw(im)
    for p in polys: dr.polygon([px(q) for q in p], fill=255, outline=255)
    return np.array(im) > 0
house = raster(T[K == 2]); away = nd.gaussian_filter(nd.distance_transform_edt(~house) / S, 2)
square = raster([[(152, 864), (200, 852), (236, 832), (239, 818), (226, 803), (201, 800), (184, 806), (150, 846)]])   # Helvetiaplatz
aerial = np.array(Image.open("dop.png").convert("RGB").crop((X0 * 10, 10000 - (Y0 + SIZE) * 10, (X0 + SIZE) * 10, 10000 - Y0 * 10)).resize((N, N), Image.BOX)).astype(float)
green = nd.gaussian_filter(((aerial[..., 1] - np.maximum(aerial[..., 0], aerial[..., 2])) > 6).astype(float), 5)
green = np.clip((green - .3) * 3, 0, 1) * (away > 2.4) * ~square
lift = (away < 2.9) | square | (green > .5); lift = nd.gaussian_filter(lift.astype(float), 3) > .5
kerb = nd.gaussian_filter((nd.distance_transform_edt(~lift) - nd.distance_transform_edt(lift)) / S, 1.5)               # + road, - pavement
half = lambda a: a.reshape(N // 2, 2, N // 2, 2).mean((1, 3))
area = np.stack([np.clip(half(kerb) * 20 + 128, 0, 255), np.clip(half(away) * 16, 0, 255), half(green) * 255, half(square * 255.0)], -1).round().astype(np.uint8)

roofs = np.zeros((SIZE, SIZE), np.float32)
for t in T[K == 0]:
    a = np.array([[p[0] - X0, Y0 + SIZE - p[1]] for p in t]); lo = np.maximum(np.floor(a.min(0)).astype(int), 0); hi = np.minimum(np.ceil(a.max(0)).astype(int) + 1, SIZE)
    if (lo >= hi).any(): continue
    im = Image.new("1", tuple(int(q) for q in hi - lo)); ImageDraw.Draw(im).polygon([tuple(q) for q in a - lo], fill=1, outline=1)
    part = roofs[lo[1]:hi[1], lo[0]:hi[0]]; part[np.array(im)] = np.maximum(part[np.array(im)], t[:, 2].mean())
w = walker(); print("Figur", len(w["position"]), "Punkte,", len(w["index"]), "Dreiecke"); w["position"] = np.round(w["position"] * 1e4).astype(np.int16)
extra = {name + k: a for name, faces in (("car_", 4200), ("carfar_", 1100)) for k, a in car(faces=faces).items()}
# every person twice: once for close by, once with few points for far away and for shadows; the last one is the shadow of the walker
for i, (style, faces) in enumerate((("short", 3400), ("coat", 3600), ("pack", 3800), ("short", 850), ("coat", 850), ("pack", 950), ("bag", 1800))):
    p = walker(.018, style, faces); p["position"] = np.round(p["position"] * 1e4).astype(np.int16)
    for k in ("position", "normal", "kind", "bone", "weight", "index"): extra[f"folk{i}_{k}"] = p[k]
    print(style, len(p["position"]), "Punkte")
del w["kind"]
# smooth pictures shrink a lot when only the step from pixel to pixel is stored
step = lambda a: np.diff(a, axis=1, prepend=a.dtype.type(0) * a[:, :1]).astype(a.dtype)
parts = {"housePosition": pos, "houseFace": face, "houseWall": wall, "ground": cm(ground, np.int16), **{"area" + c: step(area[..., i]) for i, c in enumerate("RGBA")}, "roofs": step(np.clip(roofs * 2, 0, 255).round().astype(np.uint8)), **{"walker_" + k: a for k, a in w.items()}, **extra}
head, blob, at = {"centre": [cx, cz], "size": SIZE, "parts": {}}, [], 0
for name, a in parts.items():
    a = np.ascontiguousarray(a); raw = a.tobytes(); head["parts"][name] = [str(a.dtype), at, a.size]; pad = -len(raw) % 4; blob.append(raw + b"\0" * pad); at += len(raw) + pad
text = json.dumps(head, separators=(",", ":")).encode(); text += b" " * (-len(text) % 4)
data = gzip.compress(len(text).to_bytes(4, "little") + text + b"".join(blob), 9, mtime=0); open(OUT, "wb").write(data)
print("roh", at, "verdichtet", len(data)); print({k: len(gzip.compress(np.ascontiguousarray(a).tobytes(), 9)) for k, a in parts.items()})
Image.fromarray(area[..., :3]).save("area.png")
