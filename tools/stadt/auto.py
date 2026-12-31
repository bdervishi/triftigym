"""A small hatchback, modelled as one soft shape. Windows, doors and lamps are painted by the shader (lib/city/cars.ts). Own work, no foreign model."""
import numpy as np, fast_simplification
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from skimage.measure import marching_cubes
R, X, Y = 100, 2.6, .4                 # pixels per metre and margins of the side view
def side(points, blur):
    """Signed distance to a side view with softened corners."""
    im = Image.new("L", (int(2 * X * R), int((Y * 2 + 1.6) * R))); ImageDraw.Draw(im).polygon([((x + X) * R, (y + Y) * R) for x, y in points], fill=255); m = np.array(im) > 0
    d = nd.gaussian_filter((nd.distance_transform_edt(~m) - nd.distance_transform_edt(m)) / R, blur); return lambda x, y: nd.map_coordinates(d, [(y + Y) * R, (x + X) * R], order=1, mode="nearest")
BODY = side([(-1.98, .22), (1.93, .20), (2.07, .34), (2.09, .58), (1.99, .74), (1.62, .87), (1.02, .96), (-1.86, 1.02), (-2.04, .92), (-2.09, .56), (-2.05, .30)], 4)
CABIN = side([(1.18, .90), (.34, 1.40), (-.05, 1.485), (-.95, 1.495), (-1.50, 1.42), (-1.70, 1.28), (-1.97, .90)], 5)
smax = lambda a, b, k: -smin(-a, -b, k)
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def car(p):
    x, y, z = p[..., 0], p[..., 1], np.abs(p[..., 2]); wheel = np.minimum(np.hypot(x - 1.27, y - .32), np.hypot(x + 1.27, y - .32))
    wide = .885 - .20 * np.maximum(0, (np.abs(x) - 1.35) / .74) ** 2.2 - .20 * (y - .62) ** 2 + .022 * np.exp(-((wheel - .42) / .07) ** 2) - .016 * np.exp(-((y - .47) / .06) ** 2) * (np.abs(x) < .84)
    body = smax(BODY(x, y), z - wide, .10); top = .815 - .33 * np.maximum(y - .93, 0) - .07 * ((x + .4) / 1.3) ** 2; cabin = smax(CABIN(x, y), z - top, .13)
    d = smin(body, cabin, .045); mirror = np.sqrt(((x - .66) / .075) ** 2 + ((y - 1.02) / .062) ** 2 + ((z - .915) / .085) ** 2); d = smin(d, (mirror - 1) * .062, .03)
    d = smax(d, -np.maximum(wheel - .372, .60 - z), .015)
    tyre = smax(wheel - .318, np.abs(z - .765) - .100, .03); rim = np.maximum(wheel - .215, .845 - z); return np.minimum(d, smax(tyre, -rim, .012))
def mesh(step=.026, faces=4200):
    lo, hi = np.array([-2.2, -.05, -1.1]), np.array([2.2, 1.6, 1.1]); n = np.ceil((hi - lo) / step).astype(int) + 1
    v, f, _, _ = marching_cubes(car(np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * step for i in range(3)], indexing="ij"), -1)), 0, spacing=(step,) * 3); v = v + lo
    v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=faces); v = v.astype(float); e = .006
    slope = lambda v: np.stack([car(v + np.eye(3)[i] * e) - car(v - np.eye(3)[i] * e) for i in range(3)], -1); unit = lambda g: g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
    normal = unit(slope(v)); v = v - normal * np.clip(car(v), -.02, .02)[:, None] * .9; normal = unit(slope(v)); a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.mean(np.einsum("ij,ij->i", np.cross(b - a, c - a), normal[f[:, 0]])) < 0: f = f[:, ::-1]
    return {"position": np.round(v * 1e4).astype(np.int16), "normal": np.round(normal * 127).astype(np.int8), "index": f.astype(np.uint16)}
