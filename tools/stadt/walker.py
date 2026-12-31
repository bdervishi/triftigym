"""The walker: a person in a hooded jumper with a sports bag, modelled as soft shapes around a skeleton. Own work, no foreign model."""
import numpy as np
from skimage.measure import marching_cubes
BONES = [("hips", -1, (0, .96, 0)), ("chest", 0, (0, 1.16, 0)), ("head", 1, (0, 1.50, .01)),
         ("armL", 1, (.185, 1.415, -.01)), ("foreL", 3, (.245, 1.15, -.02)), ("handL", 4, (.272, .905, .015)),
         ("armR", 1, (-.185, 1.415, -.01)), ("foreR", 6, (-.245, 1.15, -.02)), ("handR", 7, (-.272, .905, .015)),
         ("legL", 0, (.093, .93, 0)), ("shinL", 9, (.100, .50, .012)), ("footL", 10, (.104, .085, -.012)),
         ("legR", 0, (-.093, .93, 0)), ("shinR", 12, (-.100, .50, .012)), ("footR", 13, (-.104, .085, -.012))]
JUMPER, TROUSERS, SHOE, SOLE, SKIN, BAG, STRAP, HAIR = range(8)
COLOUR = np.array([(12, 98, 60), (31, 36, 46), (226, 226, 220), (244, 244, 240), (196, 148, 118), (28, 33, 36), (20, 24, 26), (52, 36, 28)], np.uint8)

def cone(p, a, b, ra, rb, flat=(1, 1, 1)):
    """Distance to a limb: a capsule whose radius runs from ra to rb, flattened by `flat`."""
    f = np.array(flat); q, a, b = p / f, np.array(a) / f, np.array(b) / f; ab = b - a
    t = np.clip(((q - a) @ ab) / max(ab @ ab, 1e-9), 0, 1); return (np.linalg.norm(q - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)) * f.min() ** .5
def ball(p, c, r): r = np.array(r); q = (p - c) / r; k = np.linalg.norm(q, axis=-1); return (k - 1) * r.min()
def soft(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)

def shapes(p, style="bag"):
    """(bone, material, distance) for every part; parts of one garment melt together. Styles: bag (the walker), short, coat, pack (people in the street)."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; out = []
    fold = .0022 * np.sin(y * 47 + np.sin(x * 19 + y * 9) * 2.4 + z * 23) * (.4 + .6 * np.sin(y * 13 + x * 17 + 1.3) ** 2) + .0010 * np.sin(y * 88 + x * 61 - z * 47)
    out.append((1, JUMPER, soft(cone(p, (0, 1.10, 0), (0, 1.33, -.005), .150, .168, (1.12, 1, .80)), cone(p, (-.10, 1.40, -.01), (.10, 1.40, -.01), .098, .098), .09) + fold))
    out.append((0, JUMPER, cone(p, (0, .985, 0), (0, 1.10, 0), .150, .150, (1.10, 1, .82)) + fold + .004 * (y < .945)))
    for s, up, lo, ha, th, sh, ft in ((1, 3, 4, 5, 9, 10, 11), (-1, 6, 7, 8, 12, 13, 14)):
        J = {i: np.array(BONES[i][2]) for i in (up, lo, ha, th, sh, ft)}
        out += [(up, JUMPER, cone(p, J[up], J[lo], .076, .058) + fold), (lo, JUMPER, cone(p, J[lo], J[ha] + (0, .012, 0), .058, .044) + fold * 1.3), (lo, JUMPER, cone(p, J[ha] + (0, .035, 0), J[ha] + (0, .012, 0), .043, .040)),
                (ha, SKIN, soft(ball(p, J[ha] + (0, -.055, .004), (.022, .052, .040)), cone(p, J[ha] + (0, -.085, .008), J[ha] + (0, -.135, .022), .020, .014, (.9, 1, 1.5)), .02)), (ha, SKIN, cone(p, J[ha] + (0, -.03, .03), J[ha] + (0, -.085, .048), .012, .010)),
                (th, TROUSERS, cone(p, J[th] + (0, .0, -.004), J[sh], .094, .066, (1, 1, 1.05)) + fold * .35), (sh, TROUSERS, soft(cone(p, J[sh], J[sh] + (0, -.13, -.022), .064, .062), cone(p, J[sh] + (0, -.13, -.022), J[ft] + (0, .045, 0), .060, .050), .03) + fold * .45),
                (ft, SHOE, soft(cone(p, J[ft] + (0, -.005, -.018), J[ft] + (s * .004, -.036, .125), .043, .031, (.98, 1, 1)), ball(p, J[ft] + (0, .015, -.012), (.041, .045, .048)), .03)),
                (ft, SOLE, np.maximum(cone(p, J[ft] + (0, -.055, -.028), J[ft] + (s * .005, -.055, .135), .048, .043, (1, 1, 1)), np.abs(y - .018) - .017))]
    if style == "coat":  # reaches the knees and swings with the thighs
        for s, th in ((1, 9), (-1, 12)): out.append((th, JUMPER, np.maximum(cone(p, (s * .045, .98, 0), (s * .070, .60, 0), .135, .160, (1, 1, .95)) + fold, .575 - y)))
    face = soft(ball(p, (0, 1.625, .022), (.074, .108, .090)), ball(p, (0, 1.575, .055), (.048, .050, .050)), .04); face = soft(face, cone(p, (0, 1.625, .108), (0, 1.598, .122), .010, .014), .018); face = soft(face, cone(p, (0, 1.46, 0), (0, 1.56, .01), .052, .050), .02)
    out.append((2, SKIN, face))
    if style == "bag":
        out.append((2, HAIR, np.maximum(ball(p, (0, 1.665, .008), (.086, .088, .100)), .098 - z * .55 + (1.60 - y) * .9 - .075)))
        # hood up: a shell around the head, open towards the front
        outer = soft(ball(p, (0, 1.640, -.018), (.118, .142, .128)), ball(p, (0, 1.505, -.040), (.112, .070, .100)), .06); opening = ball(p, (0, 1.625, .115), (.078, .112, .120))
        out.append((2, JUMPER, np.maximum(np.maximum(outer + fold * .6, -(outer + .020)), -opening)))
        out.append((1, JUMPER, cone(p, (-.05, 1.47, -.045), (.05, 1.47, -.045), .062, .062) + fold))
        # sports bag on the right hip, strap over the left shoulder
        bag = cone(p, (-.235, .93, -.205), (-.215, .93, .145), .098, .098, (.82, 1.05, 1)); out.append((0, BAG, np.maximum(bag, np.abs(z + .03) - .215)))
        for a, b in (((.085, 1.505, -.03), (-.02, 1.33, -.165)), ((-.02, 1.33, -.165), (-.185, 1.02, -.135)), ((.085, 1.505, -.03), (0, 1.33, .150)), ((0, 1.33, .150), (-.180, 1.02, .085))): out.append((1, STRAP, cone(p, a, b, .016, .016, (1.25, 1.25, .8))))
    else:
        front = z - .040 - .62 * np.maximum(y - 1.665, 0) * 1.6   # hairline: open towards the face
        cap = ball(p, (0, 1.650, -.004), (.088, .104, .106)); hair = np.maximum(cap, np.minimum(front, 1.700 - y)); hair = np.maximum(hair, 1.555 - y)
        out.append((1, JUMPER, cone(p, (-.045, 1.465, -.022), (.045, 1.465, -.022), .066, .066, (1, .8, 1)) + fold))
        if style == "coat": hair = soft(hair, np.maximum(ball(p, (0, 1.555, -.060), (.092, .150, .060)), z - .02), .03); out.append((1, STRAP, soft(ball(p, (0, 1.478, .012), (.098, .042, .094)), cone(p, (.045, 1.46, .095), (.055, 1.24, .150), .030, .036, (1.3, 1, .6)), .02)))
        if style == "pack":
            hair = np.maximum(hair, y - 1.66); out.append((2, STRAP, np.maximum(ball(p, (0, 1.662, .002), (.099, .112, .114)), 1.668 - y - z * .10)))
            out.append((1, BAG, soft(cone(p, (0, 1.12, -.215), (0, 1.36, -.200), .125, .105, (1.10, 1, .62)), cone(p, (0, 1.10, -.29), (0, 1.20, -.285), .07, .06, (1.2, 1, .5)), .03)))
            for s in (1, -1): out.append((1, BAG, cone(p, (s * .095, 1.500, -.05), (s * .105, 1.34, .152), .024, .022, (1.3, 1, .7)))); out.append((1, BAG, cone(p, (s * .105, 1.34, .152), (s * .172, 1.12, -.04), .022, .020, (1.3, 1, .7))))
        out.append((2, HAIR, hair))
    return out

def walker(step=.0165, style="bag", faces=0):
    lo, hi = np.array([-.42, -.03, -.36]), np.array([.40, 1.84, .32]); n = np.ceil((hi - lo) / step).astype(int) + 1
    grid = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * step for i in range(3)], indexing="ij"), -1)
    def total(p):
        near = {}
        for _, m, dist in shapes(p, style): near[m] = dist if m not in near else soft(near[m], dist, .028 if m in (JUMPER, TROUSERS) else .008)
        return np.minimum.reduce(list(near.values()))
    v, f, _, _ = marching_cubes(total(grid), 0, spacing=(step,) * 3); v = v + lo
    if faces:
        import fast_simplification
        v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=faces); v = v.astype(float)
    e = .004; normal = np.stack([total(v + np.eye(3)[i] * e) - total(v - np.eye(3)[i] * e) for i in range(3)], -1); normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    for _ in range(2): v = v - normal * total(v)[:, None] * .9
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if np.mean(np.einsum("ij,ij->i", np.cross(b - a, c - a), normal[f[:, 0]])) < 0: f = f[:, ::-1]
    parts = shapes(v, style); D = np.stack([d for _, _, d in parts], 1); best = D.argmin(1); mat = np.array([m for _, m, _ in parts])[best]
    bone = np.array([i for i, _, _ in parts]); same = np.array([m for _, m, _ in parts])[None] == mat[:, None]
    # neighbours in the skeleton may share a vertex, so elbows and knees bend softly; an arm never drags the body along
    parent = [q for _, q, _ in BONES]; linked = np.eye(len(BONES), dtype=bool)
    for i, q in enumerate(parent):
        if q >= 0: linked[i, q] = linked[q, i] = True
    W = np.zeros((len(v), len(BONES))); near = np.exp(-(D - D.min(1, keepdims=True)) / .018) * (same | (D - D.min(1, keepdims=True) < .004)) * linked[bone[best]][:, bone]
    for j, i in enumerate(bone): W[:, i] = np.maximum(W[:, i], near[:, j])
    if style == "coat":  # the skirt of the coat hangs between both legs
        low = (mat == JUMPER) & (v[:, 1] < .97) & np.isin(bone[best], (0, 9, 12)); t = np.clip((.97 - v[low, 1]) / .22, 0, 1) * .8; side = np.clip(.5 + v[low, 0] / .16, 0, 1)
        W[low] = 0; W[low, 0] = 1 - t; W[low, 9] = t * side; W[low, 12] = t * (1 - side)
    top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); w = np.round(w / w.sum(1, keepdims=True) * 255); w[:, 0] += 255 - w.sum(1)
    joints = np.array([p for _, _, p in BONES], np.float32); joints[:, :] = joints
    return {"position": v.astype(np.float32), "normal": np.round(normal * 127).astype(np.int8), "colour": COLOUR[mat], "kind": mat.astype(np.uint8), "bone": top.astype(np.uint8), "weight": w.astype(np.uint8), "index": f.astype(np.uint16), "joint": joints, "parent": np.array(parent, np.int8)}
