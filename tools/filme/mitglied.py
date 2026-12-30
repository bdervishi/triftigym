# "Jedes Training senkt deine Rechnung": one closed loop from the bill to the studio and back.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 22
ground()
# the bill
R.box((0,.05,.11), (4.5,1.5,.22), "grey", .04); R.box((0,.05,.225), (4.3,1.3,.012), "floor", 0)
num = word("150", (0,0,1.24), 2.75, "sign", .17)
word("CHF PRO MONAT", (-2.2,-.715,.105), .24, "sign", .003, align="LEFT")
# town inside and around the loop
for i, (x,y,a,b,h) in enumerate(((-1.7,2.9,1.5,1.3,1.5),(.3,3.1,1.5,1.1,2.4),(2.1,2.9,1.2,1.3,1.2),(-1.9,4.9,1.2,1.3,1.5),(0,5.0,1.5,1.2,.95),(1.9,4.9,1.3,1.3,1.2),
    (7.0,.6,1.7,1.7,1.9),(7.2,3.1,1.5,1.7,3.1),(6.9,5.6,1.6,1.5,1.5),(6.6,8.0,1.5,1.6,2.5),(9.4,1.6,1.7,1.9,2.6),(9.5,4.6,1.7,1.9,1.7),(9.2,7.6,1.7,1.9,3.3),(7.4,-2.4,1.9,1.5,1.1),(10,-1.6,1.8,1.9,2.2),(7.4,11,1.6,1.7,2.0),(9.8,10.8,1.8,1.9,1.5),(7.5,13.8,1.6,1.9,2.8),(10,14.2,1.9,2,2.0),
    (-6.9,6.4,1.5,1.6,1.8),(-7.0,9.0,1.6,1.7,2.7),(-9.4,7.9,1.8,1.9,1.6),(-7.4,11.8,1.6,1.8,1.4),(-9.8,11.0,1.8,1.9,2.9),(-7.6,14.6,1.7,1.9,2.3),(-10,14.4,1.8,1.9,1.5),
    (-4.2,18.6,2,1.7,2.4),(-1.6,18.9,1.8,1.6,3.4),(1.1,18.7,1.9,1.7,2.1),(3.8,18.8,1.8,1.7,2.9),(6.8,17.8,1.9,1.8,1.9),(-7.2,18.0,1.9,1.8,3.0),(9.8,17.8,1.9,1.8,2.9),(-10.2,18,1.9,1.8,2.2))): house(x,y,a,b,h,i)
R.box((-9.6,.6,-.012), (8.4,8.6,.05), "lake", .5); minster(-6.55,-2.2,.9)
for x,y,h in ((3.2,1.3,.9),(-3.2,1.4,1.0),(-3.1,6.6,.9),(3.0,7.0,1.1),(5.6,-.6,1),(5.7,4.4,.9),(-5.5,5.2,1.1),(-5.6,7.7,.9),(5.5,9.6,1.0),(-5.5,10.4,1.0),(-5.2,-3.4,.9),(5.4,-3.2,1.1),(3.9,-4.2,.8),(-3.4,3.7,.7),(3.4,4.1,.7),(-.8,7.5,.8),(.9,7.7,.7)): tree(x,y,h)
for x,y in ((3.4,-.35),(5.5,1.4),(3.75,3.4),(5.6,6.6),(3.0,8.3),(-3.4,-.35),(-3.75,3.4),(-3.0,8.3),(-5.6,9.6),(2.9,-3.0),(-2.9,-3.0)): lantern(x,y)
# the studio, open to the front
hall(13.3)
word("STUDIO", (0,16.5,2.17), .78, "sign", .07)
for x in (-3.3,-1.65,1.65,3.3): treadmill(x,14.9,P)
treadmill(0,14.9,P); bike(3.3,12.2,P/2); bike(-3.4,12.3,-P/2); bench(-3.4,10.9,P/2)
freeze((num,))
ON, QR = tablet(0,10.6,.62,0,1.0)
pads = [R.cyl((x,10.35,.095), .42, .03, "ink", "z", 56, .008) for x in (1.05,-1.05)]
rings = [R.cyl((x,10.35,.105), .36, .022, "lime", "z", 56, .004) for x in (1.05,-1.05)]
F = .09
LOOP = [(0,-1.75),(2.6,-1.75),(4.3,-.4),(4.75,2.2),(4.6,5.2),(4.2,7.9),(2.9,9.6),(1.05,10.35,F+.02),(.95,11.9,F),(.10,13.1,F),(0,14.75,.26),(-.84,14.3,F),(-1.0,12.6,F),(-1.05,10.35,F+.02),(-2.9,9.6),(-4.2,7.9),(-4.6,5.2),(-4.75,2.2),(-4.3,-.4),(-2.6,-1.75)]
path = Path(LOOP, closed=True); IN, BELT, OUTP, L = path.dist(7), path.dist(10), path.dist(13), path.len
drive = smooth_keys([(0,0),(2.3,0),(5.9,IN),(6.9,IN),(8.0,BELT),(10.6,BELT),(11.5,OUTP),(12.35,OUTP),(14.9,L),(END,L)], END, .16)
first = Thread(path); me = Ball()
belt = smooth_keys([(0,0),(8.0,0),(10.5,26),(END,26)], END, .2)
# eleven more days, each a ball on its own track beside the first
def track(i): k = (i+1)//2*(1 if i%2 else -1)*.135; q = []; n = len(LOOP); c = Path(LOOP, True); d = np.gradient(c.p, axis=0); nrm = np.stack([-d[:,1], d[:,0]], 1); nrm /= np.linalg.norm(nrm, axis=1)[:,None]+1e-9; c.p[:,:2] += nrm*(k*(1-.72*np.clip((c.p[:,1]-8.8)/2, 0, 1)))[:,None]; c.l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(c.p, axis=0), axis=1))]); c.len = c.l[-1]; return c
T0, GAP, LAP = 15.35, .21, 1.75
days = [(T0+i*GAP, Thread(c := track(i+1), .05), Ball()) for i in range(11)]
arrive = [15.05]+[a+LAP*.985 for a, _, _ in days]
coin = group(lambda: (R.cyl((0,0,0), .40, .10, "lime", "y", 64, .02), word("5", (0,-.055,-.01), .56, "ink", .012)))
cut = Camera([(0,0,-.4,2.1,10.6,-10,13),(2.2,.1,-.4,2.1,10.2,-5,14),(3.4,3.6,.4,1.4,10.2,12,27),(4.6,4.3,4.4,1.3,10.2,14,29),(5.6,2.0,9.6,1.5,8.8,10,25),(6.9,.6,10.5,1.5,7.8,8,20),(8.2,0,14.3,1.4,7.4,-10,20),(10.5,0,14.3,1.4,6.8,-26,19),(11.5,-.5,10.8,1.5,7.8,-10,20),(12.4,-.9,10.3,1.5,7.8,-6,21),(13.5,-4.4,5.4,1.3,10.2,-14,29),(14.8,0,-.4,2.1,10.4,-4,16),(15.5,0,-.2,2.0,10.6,0,20),(17.0,0,7.2,1.2,25.5,0,50),(18.3,0,7.2,1.2,25,0,50),(19.6,0,-.4,2.35,11,0,15),(END,0,-.4,2.4,10.4,4,14)], END)

def pose(t):
    d = drive(t); h, sq = hops(t, (.55,.42,.5), (6.0,.44,.8), (11.6,.44,.8), (14.95,.4,.6)); first.to(d)
    me.on(path, min(d, L-.001), h, sq, belt(t), pop(t, .05, .5) if t < 1 else 1)
    lit = [ramp(t,6.35,6.5)-ramp(t,9.5,10), ramp(t,11.95,12.1)-ramp(t,14.5,15)]; ON.hide_render = max(lit) < .5
    for k, o in enumerate(rings): o.scale = (max(.001, pop(t, (6.35,11.95)[k], .4)),)*2+(1,); o.hide_render = t < (6.35,11.95)[k]
    n = sum(t >= a+.12 for a in arrive); num.data.body = str(150-5*n); last = max([a+.12 for a in arrive if t >= a+.12], default=-9); b = math.exp(-(t-last)*7)*math.cos((t-last)*22) if t-last < 1.2 else 0
    num.scale = (1+.05*b, 1-.10*b, 1); num.data.materials[0] = M["lime"] if 0 <= t-last < .16 or t > 18.3 else M["sign"]
    p = path.pos(min(d, L)); up = pop(t, 12.05, .5); fly = ramp(t, 14.6, 15.17); q = Vector((p.x, p.y, p.z+BR*2+.62+.05*math.sin(t*5)+h)); q = q.lerp(Vector((1.0,-.35,1.9)), fly); coin.location = q; coin.rotation_euler = (0,0,(1-min(1, (t-12.05)/.9))**2*7 if t < 12.95 else 0); coin.scale = (max(.001, up*(1-.75*fly)),)*3; hide = t < 12.05 or fly >= .999
    for o in coin.children: o.hide_render = hide
    for a, th, ba in days:
        x = (t-a)/LAP; s = th.path.len*ease(x)*.5+th.path.len*min(1, max(0, x))*.5; th.to(s); ba.show(0 < x < 1); 0 < x < 1 and ba.on(th.path, min(s, th.path.len-.001), 0, 1, 0, min(1, x*12, (1-x)*12))
    cut.set(t)
run(pose)
