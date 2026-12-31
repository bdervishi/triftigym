# Shared world of the films: a miniature in clay, one ball per person, and the green thread the ball leaves behind.
# Every film is a function of time (pose), so any frame can be rendered alone and the work can be split.
# usage: <film>.py <width px> <samples> <outdir> <frames: 0-527 | 0-527:12 | 10,40>
import math, os, random, sys, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); DEMO = os.path.join(HERE, "..", "tour-demo")
FRAMES = sys.argv[4]; sys.argv = sys.argv[:4]
exec(open(os.path.join(DEMO, "gym.py")).read().split("# --- shell")[0])
from mathutils import Matrix, Vector
P = math.pi; FPS = 24; QUER = bool(os.environ.get("QUER"))  # QUER=1: wide pictures for the scroll film
def borrow(file, *names):
    lines = open(os.path.join(DEMO, file)).read().split("\n")
    for n in names:
        i = next(i for i, l in enumerate(lines) if l.startswith(f"def {n}(")); j = i+1
        while j < len(lines) and lines[j].startswith(" "): j += 1
        exec("\n".join(lines[i:j]), globals())
borrow("gym.py", "treadmill", "bike", "dumbbell", "bench", "plate", "rack")
for n, rgb, ro, me, em in (("clay", (.40,.46,.42), .66, 0, 0), ("paper", (.70,.74,.69), .7, 0, 0), ("ground", (.020,.036,.028), .9, 0, 0), ("floor", (.085,.115,.10), .72, 0, 0), ("grey", (.055,.072,.064), .5, 0, 0), ("sign", (.88,.91,.85), .55, 0, .16), ("glow", (1,.70,.33), .5, 0, 3.2), ("lamp", (1,.80,.52), .5, 0, 9), ("ink", (.012,.020,.016), .42, 0, 0), ("chrome", (.70,.71,.72), .2, 1, 0),
    ("lime", (.035,.76,.25), .34, 0, .55), ("limeoff", (.10,.13,.115), .4, 0, 0), ("pane", (.02,.03,.028), .12, 0, 0), ("tree", (.06,.17,.095), .8, 0, 0), ("lake", (.018,.06,.07), .08, 0, 0), ("amber", (.95,.42,.03), .4, 0, .25), ("busy", (.27,.32,.295), .5, 0, .10)): M[n] = mat(n, rgb, ro, me, em)
for n in ("glow","lamp","sign","amber","busy","lime"): M[n].cycles.emission_sampling = "NONE"  # they shine, but need not light the scene
for old, new in (("black","grey"),("blackm","grey"),("rubber","floor"),("seat","grey"),("screen","paper"),("red","clay"),("blue","clay"),("yellow","clay"),("wood","clay"),("steel","chrome")): M[old] = M[new]
FONT = bpy.data.fonts.load(os.environ.get("FILM_FONT", "/mnt/skills/examples/canvas-design/canvas-fonts/BricolageGrotesque-Bold.ttf"))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.42,.62,.72,1); w.node_tree.nodes["Background"].inputs[1].default_value = .42
def sky():  # lights like a blue evening, but the camera sees a dark one the white titles can stand on
    n = w.node_tree; mix, lp, bg, tc, sep, rp = [n.nodes.new("ShaderNode"+k) for k in ("MixShader","LightPath","Background","TexCoord","SeparateXYZ","ValToRGB")]; n.links.new(tc.outputs["Generated"], sep.inputs[0]); n.links.new(sep.outputs["Z"], rp.inputs[0]); n.links.new(rp.outputs[0], bg.inputs[0])
    e = rp.color_ramp.elements; e[0].position, e[0].color = 0, (.050,.085,.072,1); e[1].position, e[1].color = .42, (.010,.019,.015,1)
    n.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0]); n.links.new(n.nodes["Background"].outputs[0], mix.inputs[1]); n.links.new(bg.outputs[0], mix.inputs[2]); n.links.new(mix.outputs[0], n.nodes["World Output"].inputs[0])
sky()
def sun(d, e, ang, rgb=(1,1,1)): l = bpy.data.lights.new("s","SUN"); l.energy = e; l.angle = ang; l.color = rgb; o = bpy.data.objects.new("s", l); col.objects.link(o); o.rotation_euler = Vector(d).to_track_quat("-Z","Y").to_euler()
sun((-.62,.72,-1.05), 2.3, .14, (1,.93,.82)); sun((.8,-.35,-.6), .35, .5, (.5,.75,1))
r = sc.render; r.engine = "CYCLES"; r.image_settings.file_format = "PNG"; r.resolution_x = W; r.resolution_y = W*9//16 if QUER else W*16//9; r.use_persistent_data = True; r.fps = FPS
cy = sc.cycles; cy.samples = SPP; cy.use_adaptive_sampling = False; cy.use_denoising = True; cy.device = "CPU"; cy.max_bounces = 3; cy.diffuse_bounces = 2; cy.glossy_bounces = 2; cy.sample_clamp_indirect = 3; cy.denoiser = "OPENIMAGEDENOISE"; cy.denoising_prefilter = os.environ.get("PRE","FAST"); cy.denoising_quality = os.environ.get("DQ","BALANCED"); cy.caustics_reflective = cy.caustics_refractive = False; sc.view_settings.view_transform = "Standard"
cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co; cam.sensor_fit = "VERTICAL"; cam.sensor_height = 24; cam.lens = 32; cam.clip_end = 200; cam.dof.use_dof = True; cam.dof.aperture_fstop = .16; cam.shift_x = -.21 if QUER else 0  # wide: the action stands on the right, the words on the left

# --- time
def ease(x): x = min(1, max(0, x)); return x*x*x*(x*(6*x-15)+10)
def ramp(t, a, b): return ease((t-a)/(b-a))
def pop(t, a, d=.45):  # 0 -> 1 with a small overshoot
    x = min(1, max(0, (t-a)/d)); return 0 if x <= 0 else 1 + 2.2*(x-1)**3 + 1.2*(x-1)**2
def keys(t, ks): return float(np.interp(t, [k[0] for k in ks], [k[1] for k in ks]))
def smooth_keys(ks, end, sigma=.10, step=1/96):  # straight between the keys, corners rounded, never overshoots
    ts = np.arange(-1, end+1, step); v = np.interp(ts, [k[0] for k in ks], [k[1] for k in ks]); n = int(4*sigma/step); g = np.exp(-.5*(np.arange(-n, n+1)*step/sigma)**2); g /= g.sum()
    s = np.convolve(np.pad(v, n, mode="edge"), g, "valid"); return lambda t: float(np.interp(t, ts, s))

# --- thread and ball
class Path:  # smooth line through points (x, y[, z])
    def __init__(s, pts, closed=False, n=26):
        p = [np.array((*q, 0) if len(q) == 2 else q, float) for q in pts]; ext = [p[-1]]+p+[p[0], p[1]] if closed else [2*p[0]-p[1]]+p+[2*p[-1]-p[-2]]; out = []; s.at = []
        for i in range(len(ext)-3):
            a, b, c, d = ext[i:i+4]; s.at.append(len(out))
            for k in range(n): u = k/n; out.append(.5*((2*b)+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(3*b-a-3*c+d)*u**3))
        s.at.append(len(out)); out.append(ext[-2]); s.p = np.array(out); s.p[:,2] = np.maximum(0, s.p[:,2]); s.l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(s.p, axis=0), axis=1))]); s.len = s.l[-1]
    def pos(s, d): return Vector([float(np.interp(d, s.l, s.p[:,k])) for k in range(3)])
    def dist(s, i): return float(s.l[s.at[i]])  # length up to the i-th point
class Thread:
    def __init__(s, path, rad=.055, m="lime", lift=.03, shift=(0,0)):
        cu = bpy.data.curves.new("thread", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = rad; cu.bevel_resolution = 3; cu.use_fill_caps = True; sp = cu.splines.new("POLY"); sp.points.add(len(path.p)-1)
        for q, v in zip(sp.points, path.p): q.co = (v[0]+shift[0], v[1]+shift[1], v[2]+rad*.4+lift, 1)
        cu.bevel_factor_mapping_start = cu.bevel_factor_mapping_end = "SPLINE"; cu.materials.append(M[m]); s.cu = cu; s.ob = bpy.data.objects.new("thread", cu); col.objects.link(s.ob); s.path = path
    def to(s, d, start=0): s.ob.hide_render = bool(d-start < .02); s.cu.bevel_factor_start = max(0, start/s.path.len); s.cu.bevel_factor_end = min(1, d/s.path.len)
BR = .33
class Ball:  # a ball of thread: green with two dark bands, so its rolling can be seen
    def __init__(s, m="lime", band="ink", rad=BR):
        s.r = rad; s.root = bpy.data.objects.new("ball", None); col.objects.link(s.root); s.spin = bpy.data.objects.new("spin", None); col.objects.link(s.spin); s.spin.parent = s.root; s.spin.rotation_mode = "QUATERNION"; s.obs = [R.ball((0,0,0), rad, m)]
        for ax, x in (("x",0),): s.obs += [R.cyl((x,0,0), rad*1.006, rad*.20, band, ax, 64, 0)]
        for k in (-1,1): s.obs.append(R.cyl((k*rad*.93,0,0), rad*.40, rad*.14, band, "x", 40, .01))
        for o in s.obs: o.parent = s.spin
        s.base = bpy.data.objects.new("base", None); col.objects.link(s.base); s.tail = R.cyl((0,0,.5), .055, 1, m, "z", 20, 0); s.tail.parent = s.base; s.tail.hide_render = True; s.vis = True
    def hang(s, p, h): s.tail.hide_render = not (h > .02 and s.vis); s.base.location = p; s.base.scale = (1,1,max(.01, h+.12))  # the thread stays on the ball while it jumps
    def show(s, on): s.vis = bool(on); s.tail.hide_render = s.tail.hide_render or not on; [setattr(o, "hide_render", not bool(on)) for o in s.obs]
    def put(s, p, turn=0, head=0, sq=1, size=1):  # p: point on the ground, turn: rolled distance, head: direction, sq: squash
        s.root.location = (p[0], p[1], p[2]+s.r*sq*size); s.root.scale = (size/math.sqrt(sq), size/math.sqrt(sq), size*sq); s.root.rotation_euler = (0,0,0)
        s.spin.rotation_quaternion = (Matrix.Rotation(head-P/2, 3, "Z") @ Matrix.Rotation(-turn/s.r, 3, "X")).to_quaternion()
    def on(s, path, d, hop=0, sq=1, extra=0, size=1):
        a, b = path.pos(d-.05), path.pos(d+.05); s.h = math.atan2(b.y-a.y, b.x-a.x) if (b-a).length > .001 else getattr(s, "h", 0); p = path.pos(d); s.hang(p.copy(), hop); p.z += hop+.04; s.put(p, d+extra, s.h, sq, size); return p
def hop(t, a, d=.42, h=.75):  # height and squash of one jump
    x = (t-a)/d
    if x < -.28 or x > 1.3: return 0, 1
    if x < 0: return 0, 1-.26*math.sin((x+.28)/.28*P)
    if x > 1: return 0, 1-.24*math.sin((x-1)/.3*P)
    return 4*h*x*(1-x), 1+.12*math.sin(x*P)
def hops(t, *js): a = [hop(t, *(j if isinstance(j, tuple) else (j,))) for j in js]; return sum(x[0] for x in a), min((x[1] for x in a), key=lambda v: -abs(v-1))

# --- things
def group(f, at=(0,0,0)):  # objects that move together
    old = set(bpy.data.objects); f(); e = bpy.data.objects.new("g", None); col.objects.link(e); e.location = at
    for o in [o for o in bpy.data.objects if o not in old and o is not e]:
        if o.parent is None: o.parent = e; o.matrix_parent_inverse = Matrix.Identity(4)
    return e
def word(t, c, size, m="ink", depth=.12, up=True, align="CENTER"):
    o = R.text(t, c, size, m, (P/2,0,0) if up else (0,0,0), depth); o.data.font = FONT; o.data.align_x = align; o.data.offset = 0; o.data.bevel_depth = min(.018, depth*.2); o.data.bevel_resolution = 2; return o
def sign(t, x, y, z, size):  # bright letters on a dark board, so they stand out from the houses behind
    o = word(t, (x,y,z), size, "sign", .05); bpy.context.view_layer.update(); R.box((x,y+.10,z), (o.dimensions.x+size*.8,.12,size*1.42), "ink", .04)
def boat(x, y, a): k = Kit((x,y,0), a); k.box((0,0,.10), (.32,.95,.14), "paper", .05); k.cyl((0,.05,.62), .016, 1.05, "grey"); k.box((0,-.16,.62), (.02,.42,.80), "sign", .005, (.24,0,0))
def ground(): R.box((0,8,-.5), (160,160,1), "ground", 0)
def house(x, y, sx, sy, h, seed=0):
    g = random.Random(seed*7919+int(x*10)*31+int(y*10)); R.box((x,y,h/2), (sx,sy,h), "clay" if g.random() < .6 else "paper", .03); R.box((x,y,h+.03), (sx+.06,sy+.06,.07), "paper", .015)
    if g.random() < .6: R.box((x+sx*.18,y+sy*.1,h+.16), (sx*.3,sy*.3,.22), "clay", .02)
    nx, nz = max(2, int(sx/.42)), max(1, int(h/.5))
    for i in range(nx):
        for k in range(nz):
            if g.random() < .82: R.box((x-sx/2+sx*(i+.5)/nx, y-sy/2-.004, .32+k*(h-.25)/nz), (sx/nx*.5,.02,.25), "glow" if g.random() < .42 else "pane", .003)
    for i in range(max(2, int(sy/.42))):
        for k in range(nz):
            if g.random() < .8: n = max(2, int(sy/.42)); [R.box((x+q*(sx/2+.004), y-sy/2+sy*(i+.5)/n, .32+k*(h-.25)/nz), (.02,sy/n*.5,.25), "glow" if g.random() < .35 else "pane", .003) for q in (-1,1)]
def tree(x, y, h=.9): R.cyl((x,y,h*.22), .045, h*.45, "clay", "z", 12, 0); R.ball((x,y,h*.7), h*.34, "tree", (1,1,1.12))
def lantern(x, y): R.cyl((x,y,.32), .02, .64, "grey", "z", 10, 0); R.ball((x,y,.68), .065, "lamp")
def minster(x, y, s=1):  # two towers everybody in Zürich knows
    R.box((x,y+.9*s,.65*s), (1.25*s,2.2*s,1.3*s), "clay", .03)
    for k in (-1,1): X = x+k*.42*s; R.box((X,y,1.15*s), (.62*s,.62*s,2.3*s), "paper", .02); R.cyl((X,y,2.42*s), .27*s, .24*s, "clay", "z", 8, 0); R.ball((X,y,2.56*s), .25*s, "grey", (1,1,1.15)); R.cyl((X,y,2.98*s), .02*s, .35*s, "grey"); [R.box((X,y-.315*s,z*s), (.16*s,.02,.34*s), "glow", .003) for z in (.8,1.35,1.9)]
def tablet(x, y, z=.95, a=0, s=1):  # returns the lit front, so it can answer a check-in
    k = Kit((x,y,0), a); k.cyl((0,0,.03), .22*s, .05, "grey", "z", 40); k.tube((0,0,.05), (0,.03,z), .035*s, "grey"); k.box((0,-.02,z+.12), (.62*s,.06,.82*s), "ink", .02, (-.28,0,0)); off = k.box((0,-.056,z+.13), (.54*s,.02,.74*s), "paper", .004, (-.28,0,0)); on = k.box((0,-.062,z+.13), (.54*s,.02,.74*s), "lime", .004, (-.28,0,0))
    g = random.Random(3); q = []
    for i in range(7):
        for j in range(7):
            c = (i in (0,2) and j < 3 or i == 1 and j in (0,2)) or (i in (4,6) and j < 3 or i == 5 and j in (0,2)) or (i in (0,2) and j > 3 or i == 1 and j in (4,6)) or g.random() < .45
            if c: u, v = (i-3)*.062*s, (j-3)*.062*s; q.append(k.box((u, -.076-v*math.sin(.28), z+.13-v*math.cos(.28)), (.056*s,.012,.056*s), "ink", 0, (-.28,0,0)))
    return on, q

def hall(y=0, sx=9.6, x=0):  # a studio without roof and front, so everybody can look in; x and y are its middle
    h = sx/2; R.box((x,y,.02), (sx,6.6,.10), "paper", .03); R.box((x,y,.075), (sx-.3,6.3,.012), "floor", 0); R.box((x,y+3.25,.95), (sx,.14,1.9), "paper", .02); R.box((x-h+.05,y+.1,.95), (.14,6.4,1.9), "paper", .02); R.box((x+h-.05,y+1.3,.95), (.14,4,1.9), "paper", .02)
    [R.ball((x+q,y+3.14,1.78), .05, "lamp") for q in np.linspace(-h+.6,h-.6,int(sx*1.25))]
def freeze(keep=()):  # everything built so far stands still: one mesh per material, so a frame starts quickly
    import bmesh
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); by = {}; keep = set(keep)
    obs = [o for o in bpy.data.objects if o.type in ("MESH","FONT") and o not in keep and o.parent is None]
    for o in obs:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); n = o.data.materials[0].name
        by.setdefault(n, bmesh.new()).from_mesh(me); bpy.data.meshes.remove(me)
    for n, bm in by.items(): me = bpy.data.meshes.new(n); bm.to_mesh(me); bm.free(); me.materials.append(bpy.data.materials[n]); o = bpy.data.objects.new("fest-"+n, me); col.objects.link(o)
    for o in obs: bpy.data.objects.remove(o, do_unlink=True)

def circle(x, y, rad, z=0, a=0, turns=1):  # points of a round path that starts at angle a (degrees)
    n = round(12*turns); return [(x+rad*math.cos(math.radians(a+30*k)), y+rad*math.sin(math.radians(a+30*k)), z) for k in range(n+1)]
def rect(x, y, a, b, z, q=.16): return Path([(x+a*s,y+b*u,z) for s,u in ((0,-1),(1-q/a,-1),(1,-1+q/b),(1,0),(1,1-q/b),(1-q/a,1),(0,1),(-1+q/a,1),(-1,1-q/b),(-1,0),(-1,-1+q/b),(-1+q/a,-1))], True, 10)

# --- camera and rendering
class Camera:  # keys: (t, x, y, z looked at, distance, azimuth, elevation); corners are rounded over time
    def __init__(s, ks, end, sigma=.42): s.f = [smooth_keys([(k[0], k[i]) for k in ks], end, sigma) for i in range(1, 7)]
    def set(s, t):
        x, y, z, d, az, el = (f(t) for f in s.f); a, e = math.radians(az), math.radians(el); v = Vector((math.sin(a)*math.cos(e), -math.cos(a)*math.cos(e), math.sin(e))); co.location = Vector((x,y,z))+v*d; co.rotation_euler = (-v).to_track_quat("-Z","Y").to_euler(); cam.dof.focus_distance = d
def run(pose):
    fs = []
    for part in FRAMES.split(","): a, _, st = part.partition(":"); lo, _, hi = a.partition("-"); fs += range(int(lo), int(hi or lo)+1, int(st or 1))
    os.makedirs(OUT, exist_ok=True); done = 0; t0 = time.time()
    for f in fs:
        p = f"{OUT}/{f:04d}.png"
        if os.path.exists(p): continue
        try: os.close(os.open(p+".lock", os.O_CREAT|os.O_EXCL))
        except FileExistsError: continue  # another worker has it
        pose(f/FPS); sc.cycles.seed = f; bpy.context.view_layer.update(); r.filepath = p[:-4]+"_.png"; bpy.ops.render.render(write_still=True); os.replace(r.filepath, p); os.remove(p+".lock"); done += 1
    print("DONE", done, round((time.time()-t0)/max(1, done), 2), "s je Bild", flush=True)
