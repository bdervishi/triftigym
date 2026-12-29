# The four objects on the dashboards (/member, /gym, /admin, /installateur), each on a transparent ground.
# usage: helden.py <width %> <samples> <outdir> <hantel|studio|hoch|haus|kamera>[,alle|raum]
import os, sys
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "stills.py")).read().split("# --- shell")[0])
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view as see
KIND = ONLY[0]
# an architect's model in greys; orange is kept for the one thing that needs somebody
for n, rgb, ro, me in (("clay", (.80,.80,.78), .62, 0), ("paper", (.90,.90,.88), .7, 0), ("floor", (.60,.61,.60), .72, 0), ("grey", (.34,.35,.35), .5, 0), ("ink", (.022,.027,.025), .46, 0), ("iron", (.05,.055,.055), .34, .35), ("chrome", (.70,.71,.72), .2, 1), ("signal", (.93,.17,.012), .42, 0), ("pane", (.09,.11,.12), .12, 0)): M[n] = mat(n, rgb, ro, me)
for old, new in (("black","grey"),("blackm","grey"),("rubber","floor"),("lime","clay"),("teal","clay"),("turf","floor"),("seat","grey"),("screen","paper"),("red","clay"),("blue","clay"),("yellow","clay"),("dark","grey"),("wall","paper"),("steel","chrome"),("wood","clay"),("ledlime","paper")): M[old] = M[new]
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1,1,1,1); w.node_tree.nodes["Background"].inputs[1].default_value = .62
def sun(d, e, ang): l = bpy.data.lights.new("s","SUN"); l.energy = e; l.angle = ang; o = bpy.data.objects.new("s", l); col.objects.link(o); o.rotation_euler = Vector(d).to_track_quat("-Z","Y").to_euler()
r = sc.render; r.engine = "CYCLES"; r.film_transparent = True; r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"
P = math.pi; sc.cycles.samples = SPP; sc.cycles.use_adaptive_sampling = True; sc.cycles.use_denoising = True; sc.cycles.device = "CPU"; sc.view_settings.view_transform = "Standard"
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co
def look(at, az, el, scale, px, py):  # az: 0 = from the front (-y), positive = from the right
    a, e = math.radians(az), math.radians(el); d = Vector((math.sin(a)*math.cos(e), -math.cos(a)*math.cos(e), math.sin(e))); co.location = Vector(at) + d*30; co.rotation_euler = (-d).to_track_quat("-Z","Y").to_euler()
    cam.ortho_scale = scale; cam.sensor_fit = "HORIZONTAL"; cam.clip_end = 100; r.resolution_x = int(px*W/100); r.resolution_y = int(py*W/100); bpy.context.view_layer.update()
def spot(p): v = see(sc, co, Vector(p)); return round(v.x*100, 2), round(100-v.y*100, 2)
def shoot(n): t = time.time(); r.filepath = f"{OUT}/{n}.png"; bpy.ops.render.render(write_still=True); print("DONE", n, round(time.time()-t, 1), flush=True)
def made(f): old = set(bpy.data.objects); f(); return [o for o in bpy.data.objects if o not in old]
def drop(obs): [bpy.data.objects.remove(o, do_unlink=True) for o in obs]
def alone(n, obs, m=.012):  # only the box around these objects; everything else stays out of the picture but keeps its shadow and cover
    bpy.context.view_layer.update(); pts = [see(sc, co, o.matrix_world @ Vector(c)) for o in obs for c in o.bound_box]; r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = max(0, min(p.x for p in pts)-m), min(1, max(p.x for p in pts)+m); r.border_min_y, r.border_max_y = max(0, min(p.y for p in pts)-m*2), min(1, max(p.y for p in pts)+m*2)
    shoot(n); print("BOX", n, [round(v*100, 3) for v in (r.border_min_x, 1-r.border_max_y, r.border_max_x-r.border_min_x, r.border_max_y-r.border_min_y)], flush=True); r.use_border = False
def holdout(obs, on=True):
    for o in obs: o.is_holdout = on

if KIND == "hantel":  # one plate per training, up to 16 on each side
    sun((-.5,.75,-1), 2.6, .3); sun((.9,.5,-.5), .8, .6)
    def bar():
        R.cyl((0,0,0),.0165,.74,"chrome","x",40,0); [R.cyl((s*.13,0,0),.0175,.17,"grey","x",40,0) for s in (-1,1)]
        for s in (-1,1): R.cyl((s*.375,0,0),.042,.03,"chrome","x",48,.006); R.cyl((s*.80,0,0),.027,.84,"chrome","x",48,.004); R.cyl((s*1.222,0,0),.029,.012,"grey","x",48,.003)
    B = made(bar); look((0,0,0), 30, 5, 2.40, 1800, 440); shoot("stange")
    def disc(x, m):
        R.cyl((x,0,0),.225,.030,m,"x",96,.006); R.cyl((x,0,0),.206,.034,m,"x",96,.002); R.cyl((x,0,0),.165,.040,m,"x",96,.006); R.cyl((x,0,0),.06,.044,"chrome","x",48,.004)
    holdout(B); order = [s*(.415+i*.0505) for i in range(16) for s in (1,-1)]
    for m, pre in (("iron","p"),("signal","s")):
        for i, x in enumerate(order[:31]):
            if len(ONLY) > 1 and str(i) not in ONLY[1:]: continue
            o = made(lambda: disc(x, m)); alone(f"{pre}{i}", o, .004); drop(o)

def borrow(file, *names):  # functions from the neighbouring scripts
    lines = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), file)).read().split("\n")
    for n in names:
        i = next(i for i, l in enumerate(lines) if l.startswith(f"def {n}(")); j = i+1
        while j < len(lines) and lines[j].startswith(" "): j += 1
        exec("\n".join(lines[i:j]), globals())

if KIND in ("studio","hoch"):  # the studio as a model; one dark figure per person training right now
    borrow("stills.py", "treadmill", "bike", "dumbbell", "bench", "plate", "rack"); borrow("kamera.py", "limb", "runner", "rider")
    M["body"] = M["shirt"] = M["legs"] = M["ink"]; P = math.pi
    sun((.55,.8,-1.25), 2.0, .12)
    def hall():
        R.box((0,0,-.1),(12,7,.2),"paper",.02); R.box((-1.6,-.2,.005),(8.4,6.2,.01),"floor",0); R.box((0,3.45,.65),(12,.1,1.3),"paper",.01); R.box((-5.95,-.05,.65),(.1,6.9,1.3),"paper",.01)
        for i in range(4): treadmill(-4.9+i*1.25, 2.1, P)
        for i in range(3): bike(-4.7+i*1.25, -.35, P)
        rack(1.6,2.2); bench(-4.6,-2.5,P/2); bench(-2.4,-2.5,P/2)
        [R.box((1.75,-2.75+t*.0,.3+t*.32),(2.3,.34,.03),"grey") for t in range(2)]; [R.box((1.75+s*1.15,-2.75,.4),(.05,.4,.8),"grey") for s in (-1,1)]; [dumbbell(.8+i*.27,-2.75,.41+t*.32,.075,.3) for t in range(2) for i in range(8)]
        for x in (-.55,.75): R.box((x,-.5,.02),(.8,1.7,.03),"grey",.01)
        R.box((4.5,1.9,.5),(.65,2.2,1.0),"clay",.03); R.box((4.5,1.9,1.02),(.8,2.35,.05),"grey",.01); R.box((5.2,-2.2,.22),(.7,1.7,.42),"clay",.08)
    H = made(hall)
    def tablet(m): R.box((4.42,1.35,1.2),(.05,.34,.27),"grey",.01,(0,-.3,0)); R.box((4.455,1.35,1.205),(.02,.29,.22),m,0,(0,-.3,0)); R.box((4.42,1.35,1.06),(.12,.1,.05),"grey",.01)
    def watch(m): R.tube((-5.88,3.36,1.2),(-5.88,3.36,2.05),.03,"grey"); R.ball((-5.8,3.28,2.08),.17,m); R.cyl((-5.71,3.19,2.03),.07,.05,"ink","z")
    look((.05,.1,.72), 32, 34, 14.4, 1900, 1220) if KIND == "studio" else look((.1,.1,.42), 72, 50, 10.9, 1000, 1190)
    def stand(x,y,a=0,arms=0):  # arms: 0 down, 1 forward with dumbbells, 2 up
        k = Kit((x,y,0),a); [limb(k,[(s*.1,0,.95),(s*.12,-.02,.5),(s*.12,.02,.08)],.065,"legs") for s in (-1,1)]; [k.box((s*.12,-.05,.05),(.1,.27,.09),"body",.03) for s in (-1,1)]
        k.ball((0,0,1.0),.15,"legs",(1,.8,.8)); k.ball((0,0,1.24),.19,"shirt",(1,.72,1.35)); k.ball((0,0,1.4),.17,"shirt",(1.2,.7,.7)); k.tube((0,0,1.45),(0,0,1.6),.055,"body"); k.ball((0,0,1.7),.115,"body",(.9,1,1.15))
        for s in (-1,1): limb(k, {0:[(s*.21,0,1.43),(s*.27,.02,1.17),(s*.25,-.06,.93)],1:[(s*.21,0,1.43),(s*.25,0,1.17),(s*.22,-.26,1.22)],2:[(s*.21,0,1.43),(s*.34,-.02,1.6),(s*.27,-.02,1.86)]}[arms],.046,"body")
    def lie(x,y,a=0):  # on the mat or bench, head at +y
        z = .17; k = Kit((x,y,0),a); k.ball((0,.12,z),.19,"shirt",(1,1.4,.62)); k.ball((0,-.2,z),.15,"legs",(1,1,.7)); k.ball((0,.55,z+.02),.115,"body",(.9,1.15,1)); [limb(k,[(s*.1,-.22,z),(s*.12,-.5,z+.34),(s*.12,-.78,z-.04)],.062,"legs") for s in (-1,1)]; [limb(k,[(s*.2,.3,z),(s*.3,.12,z),(s*.12,-.02,z+.16)],.045,"body") for s in (-1,1)]
    T = lambda i: (lambda: (lambda k: k)(turned(runner,-4.9+i*1.25,2.1))); B = lambda i: (lambda: turned(rider,-4.7+i*1.25,-.35))
    def turned(f,x,y):  # runner and rider look to -y; the machines here face the wall
        global Kit; K = Kit; Kit = lambda o=(0,0,0),a=0: K((x,y,o[2]),P); f(x,y); Kit = K
    WHO = [T(1),B(0),lambda: stand(1.6,1.25,0,2),lambda: stand(1.2,-2.05,P,1),T(3),lambda: lie(-.55,-.5),B(2),lambda: stand(2.3,-1.95,P-.3,0),T(0),lambda: stand(-3.5,-1.85,.4,1),lambda: lie(.75,-.5),B(1),T(2),lambda: stand(3.4,.9,-P/2,0),lambda: stand(-1.2,-1.75,-.5,1),lambda: stand(3.3,-1.2,2.2,0)]
    if len(ONLY) > 1 and ONLY[1] == "alle": [f() for f in WHO]; tablet("signal"); watch("signal"); shoot("alle"); sys.exit()
    o = made(lambda: tablet("ink")); shoot("raum"); drop(o)
    if len(ONLY) > 1 and ONLY[1] == "raum": sys.exit()
    for n, f in [("tablet",lambda: tablet("signal")),("kamera",lambda: watch("clay")),("kamera-aus",lambda: watch("signal"))]+[(f"f{i}",f) for i,f in enumerate(WHO)]:
        o = made(f); alone(n, o); drop(o)

if KIND == "haus":  # a studio as a house: every storey stands for visits; the site hut is an application
    sun((.5,.75,-1.1), 2.05, .15); look((0,0,.9), 32, 24, 5.4, 640, 760); print("STOREY", spot((0,0,0)), spot((0,0,.78)), flush=True); A = 1.5
    def windows(z, door=False):
        for i in range(4):
            x = -1.05+i*.7
            if not (door and i in (1,2)): R.box((x,-A-.005,z+.4),(.5,.03,.46),"pane",.004)
            R.box((A+.005,x,z+.4),(.03,.5,.46),"pane",.004)
    def ground(): R.box((0,0,.39),(3,3,.78),"clay",.015); windows(0,True); R.box((0,-A-.01,.31),(1.1,.05,.62),"ink",.004); R.box((0,-A-.22,.68),(1.4,.5,.05),"grey",.005)
    def storey(): R.box((0,0,.39),(3,3,.78),"clay",.015); R.box((0,0,.012),(3.05,3.05,.024),"grey",.004); windows(0)
    def roof(): R.box((0,0,.04),(3.12,3.12,.08),"paper",.01); R.box((.6,.5,.22),(.8,.7,.3),"grey",.02); R.cyl((-.7,.6,.2),.22,.24,"grey")
    def plot(): R.box((0,0,-.05),(3.7,3.7,.1),"paper",.01)
    def site():
        R.box((0,0,.03),(3,3,.06),"floor",.01)
        for x in (-1.3,-.43,.43,1.3):
            for y in (-1.3,1.3): R.tube((x,y,0),(x,y,1.9),.045,"signal")
        for z in (.75,1.5): [R.tube((-1.4,y,z),(1.4,y,z),.04,"signal") for y in (-1.3,1.3)]; [R.tube((x,-1.4,z),(x,1.4,z),.04,"signal") for x in (-1.3,1.3)]; R.box((0,-1.3,z+.05),(2.7,.42,.04),"clay",.004)
        R.box((-.2,.2,.3),(1.5,1.2,.5),"clay",.01)
    for n, f in (("grund",plot),("erdgeschoss",ground),("stock",storey),("dach",roof),("baustelle",site)): o = made(f); shoot(n); drop(o)

if KIND == "kamera":  # one camera of the order, hanging from the ceiling
    sun((.6,.9,-.8), 2.4, .3); sun((-.8,.4,-.2), .7, .5); look((0,0,-.27), 24, -4, .56, 560, 700)
    def camera(m):
        R.cyl((0,0,-.012),.17,.024,"paper"); R.cyl((0,0,-.10),.032,.17,"clay"); R.cyl((0,0,-.205),.15,.06,m,"z",64,.02); R.ball((0,0,-.34),.205,m,(1,1,.98))
        d = Vector((.30,-.86,-.40)).normalized(); c = Vector((0,0,-.34)); [(lambda o: setattr(o, "rotation_euler", d.to_track_quat("Z","Y").to_euler()))(R.cyl(tuple(c+d*l/2), q, l, m2, n=72, bev=.004)) for l, q, m2 in ((.200,.135,"ink"),(.212,.072,"iron"),(.216,.046,"pane"))]
        s = d.cross(Vector((0,0,1))).normalized(); u = s.cross(d); [R.ball(tuple(c+d*.198+s*math.cos(a)*.105+u*math.sin(a)*.105),.010,"clay") for a in [i*P/4 for i in range(8)]]
    for n, m in (("kamera","paper"),("kamera-offen","signal")): o = made(lambda: camera(m)); shoot(n); drop(o)
