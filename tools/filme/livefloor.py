# "Sehen, was gerade frei ist": the thread draws the zones, colours them and leads straight to the free machine.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 18.5; F = .09
ground(); hall(0,7.5)
for x in (-2.25,0,2.25): treadmill(x,1.85,P)
bike(-2.25,-.55,P); bike(0,-.55,P); bench(2.25,-.6,0)
for i, (x,y,a,b,h) in enumerate(((-4.6,6.4,1.9,1.7,2.3),(-1.6,6.9,1.8,1.6,3.2),(1.5,6.7,1.9,1.7,2.4),(4.6,6.4,1.8,1.7,2.9),(-7.4,5.4,1.9,1.8,2.8),(7.4,5.5,1.9,1.8,2.0),(-6.3,1.8,1.7,1.8,1.8),(6.3,1.9,1.7,1.8,3.0),(-6.3,-1.6,1.7,1.8,2.7),(6.3,-1.5,1.7,1.8,1.7),(-6.3,-5.2,1.7,1.7,1.5),(6.3,-5.2,1.7,1.7,2.3),(-9.8,-.2,1.8,1.9,2.2),(9.8,.3,1.8,1.9,2.4))): house(x,y,a,b,h,i+80)
for x,y,h in ((-4.7,-3.9,1),(4.7,-4.4,.9),(-4.4,-6.6,.8),(4.9,-7.0,1)): tree(x,y,h)
for x,y in ((-3.2,-4.3),(3.4,-4.2),(-4.6,.4),(4.6,.4)): lantern(x,y)
# the camera on its mast
EYE = Vector((-1.1,3.05,3.5)); R.cyl((EYE.x,EYE.y+.35,1.75), .05, 3.5, "grey", "z", 20); R.tube((EYE.x,EYE.y+.35,3.5), tuple(EYE), .04, "grey"); R.cyl((EYE.x,EYE.y+.35,.1), .05, .1, "grey", "z", 20)
# the phone, as big as a door
PX, PY = -1.1, -5.0; R.box((PX,PY,1.62), (1.72,.16,3.14), "ink", .07); R.box((PX,PY-.075,1.62), (1.56,.03,2.96), "limeoff", .03); word("Live Floor", (PX-.66,PY-.10,2.78), .25, "sign", .008, align="LEFT"); R.box((PX,PY,.03), (2.1,.6,.06), "grey", .02)
freeze()
head = group(lambda: (R.ball((0,0,0), .20, "sign"), R.cyl((0,-.17,0), .115, .10, "ink", "y", 40), R.cyl((0,-.225,0), .05, .02, "lime", "y", 30, 0)), EYE); head.rotation_mode = "QUATERNION"; head.scale = (1.7,)*3
Z = [(-2.25,1.6),(0,1.6),(2.25,1.6),(-2.25,-.6),(0,-.6),(2.25,-.6)]; FREE = 2; HX, HY = .96, .98
def rect(x, y, a, b, z): q = .16; return Path([(x+a*s,y+b*u,z) for s,u in ((0,-1),(1-q/a*1.0,-1),(1,-1+q/b),(1,0),(1,1-q/b),(1-q/a,1),(0,1),(-1+q/a,1),(-1,1-q/b),(-1,0),(-1,-1+q/b),(-1+q/a,-1))], True, 10)
zones = []
for i, (x,y) in enumerate(Z):
    kind = "lime" if i == FREE else "busy"; t0 = 3.6+(x+2.25)/4.5*1.5; u, v = PX-.505+.505*(i%3), 1.98-.80*(i//3)
    zones.append((t0, Thread(rect(x,y,HX,HY,F), .035), [R.box((x,y,F-.002), (HX*2-.1,HY*2-.1,.012), m, 0) for m in ("lime","busy")], [R.box((u,PY-.105,v), (.45,.02,.70), m, .02) for m in ("limeoff","lime","busy")], kind, [word(k, (u,PY-.125,v), .15, "ink", .004) for k in ("frei","belegt")]))
scan = R.box((0,0,F+.02), (.05,5.2,.02), "lime", 0); beams = [R.cyl((0,0,0), .012, 1, "lime", "z", 8, 0) for _ in range(2)]
for b in beams: b.rotation_mode = "QUATERNION"
data = Path([(1.29,1.5,F),(1.13,1.0,F),(1.12,-.6,F),(.9,-2.0,F),(-.3,-3.0,F),(-1.0,-3.8),(-1.1,-4.6),(-1.1,-4.9,.03)]); feed = Thread(data, .045)
crowd = []
for i, (x,y) in enumerate(Z):
    if i != FREE: b = Ball("sign"); crowd.append((i, b, (x, y-.0 if i < 3 else y, .22 if i < 3 else .50 if i > 4 else .95)))
walk = Path([(2.0,-11),(1.3,-8.6),(.55,-6.1),(.75,-4.6),(1.0,-3.2,F),(1.14,-1.8,F),(1.12,-.5,F),(1.4,.35,F),(2.1,.72,F),(2.25,1.7,.26)]); W1 = walk.dist(2); way = Thread(walk); me = Ball(); L = walk.len
go = smooth_keys([(0,W1*.35),(1.4,W1),(12.1,W1),(14.0,L),(END,L)], END, .16); belt = smooth_keys([(14.1,0),(END,38)], END, .25)
cut = Camera([(0,.1,-4.6,2.1,11.4,-9,20),(2.4,.2,-3.4,2.0,11.6,2,22),(3.4,-.3,.9,2.5,13.6,-8,24),(4.4,0,.6,2.9,16.2,2,37),(6.1,0,.4,2.4,16.8,4,45),(8.0,0,.2,2.0,15.6,-4,47),(9.2,-.42,-5.0,2.25,8.8,-6,11),(11.7,-.42,-5.0,2.25,8.1,5,11),(12.9,.7,-2.0,1.8,11.0,8,30),(14.3,2.0,1.5,1.8,8.2,-8,24),(15.2,1.9,1.5,1.9,8.2,-14,24),(16.4,0,.2,3.4,17.8,0,34),(END,0,.2,3.5,17.2,-4,33)], END)
def pose(t):
    d = go(t); h, sq = hops(t, (1.75,.36,.2), (11.55,.40,.24), (13.72,.42,.25)); way.to(d); p = walk.pos(min(d, L))
    if 1.5 < t < 12.15:  # looks around: left, right, then at the phone
        a = keys(t, [(1.5,1.9),(2.0,2.8),(2.3,2.8),(2.9,.5),(8.4,.5),(9.0,2.7),(11.6,2.7),(12.15,1.4)]); me.hang(p, h); me.put(Vector((p.x,p.y,p.z+h+.04)), W1, a, sq)
    else: me.on(walk, min(d, L-.001), h, sq, belt(t))
    for i, b, q in crowd:
        if i < 3: b.put(Vector(q), t*9+i, P/2)
        else: k, s = hop((t+i*.21) % .95, .25, .5, .28 if i > 4 else .12); b.put(Vector((q[0],q[1],q[2]+k)), t*(6 if i < 5 else 0), P/2, s)
    x = keys(t, [(3.2,-3.6),(5.6,3.6)]); on = 3.2 < t < 5.6; scan.hide_render = not on; scan.location.x = x
    aim = Vector((x if on else keys(t, [(0,-1),(2.2,1.5),(3.2,-3.6)]) if t < 3.2 else 3.6+(-2.4)*ramp(t,5.6,6.6), 0, 0)); v = aim-EYE; head.rotation_quaternion = v.to_track_quat("-Y","Z")
    for b, y in zip(beams, (-2.5,2.5)): b.hide_render = not on; e = Vector((x,y,F))-EYE; b.location = EYE+e/2; b.scale = (1,1,e.length); b.rotation_quaternion = e.to_track_quat("Z","Y")
    taken = t >= 13.95
    for i, (t0, th, fill, tile, kind, say) in enumerate(zones):
        th.to(th.path.len*ramp(t, t0-.15, t0+.75)); s = pop(t, 6.15+i*.07, .4); now = "busy" if i == FREE and taken else kind; th.cu.materials[0] = M[now if s > .5 else "lime"]
        for o, m in zip(fill, ("lime","busy")): o.hide_render = s < .01 or m != now; o.scale = (max(.001, s),)*2+(1,)
        q = pop(t, 9.35+i*.08, .35); beat = 1+.07*math.sin((t-10)*7) if i == FREE and 10.2 < t < 13.9 else 1
        for o, m in zip(tile, ("limeoff","lime","busy")): o.hide_render = (m != now) if q > .5 else m != "limeoff"; o.scale = (beat*(.8+.2*q if q > .5 else 1),)*3
        for o, k in zip(say, ("lime","busy")): o.hide_render = q < .5 or k != now
    feed.to(data.len*ramp(t, 8.3, 9.4), data.len*ramp(t, 11.9, 13.1)); cut.set(t)
run(pose)
