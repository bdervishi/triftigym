# "Deine Woche": one thread through three studios, and the light of every day.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 18; F = .09; SITE = [(-3.2,2.5,1),(3.3,13.2,1),(-2.2,24.4,-1)]  # one behind the other, so the thread climbs the tall picture; last: which way round
ground()
for (x,y,_), s in zip(SITE, ("BEIM BÜRO","UM DIE ECKE","AM SEE")): hall(y, 5.4, x); sign(s, x, y+3.2, 2.36, .52)
(ax,ay,_), (bx,by,_), (cx_,cy_,_) = SITE
[treadmill(ax+q,ay+1.6,P) for q in (-1.7,0,1.7)]; R.box((ax-1.9,ay-1.0,.10), (.8,1.5,.03), "limeoff", .01)
rack(bx-1.45,by+2.0); bench(bx+.75-.75,by+1.4,0); R.box((bx+1.9,by+1.4,.13), (.5,1.9,.05), "grey", .01); [dumbbell(bx+1.9,by+.72+.34*i,.24,.10,.42) for i in range(5)]
[bike(cx_+q,cy_+1.4,P) for q in (-1.5,0,1.5)]
g = random.Random(5)
for i, (x,y) in enumerate(((-7.6,-.4),(-7.8,2.2),(-7.7,4.8),(-6.0,8.0),(-3.7,8.4),(-10.4,.8),(-10.5,3.8),(-10.2,6.8),(-8.4,8.2))): house(x, y, 1.9, 1.8, (3.0 if i < 5 else 4.6)+1.5*g.random(), i+120)  # offices
for i, (x,y) in enumerate(((8.6,9.6),(8.7,12.2),(8.6,14.8),(11.2,10.8),(11.3,13.8),(-2.6,13.4),(-2.8,15.6),(-5.2,14.4),(8.7,17.4),(11.2,17.0),(6.9,3.0),(7.0,.4),(9.6,1.8),(9.6,5.0),(7.1,5.8))): house(x, y, 1.8, 1.7, 1.1+1.1*g.random(), i+140)  # homes
for i, (x,y) in enumerate(((3.6,22.4),(3.8,24.9),(3.7,27.4),(6.3,23.4),(6.4,26.2),(-.6,30.4),(1.7,30.6),(4.1,30.4),(8.9,24.6),(6.8,30.2))): house(x, y, 1.7, 1.6, 1.0+1.0*g.random(), i+160)
minster(-4.6,30.0,.95); R.box((-11.0,23.0,-.02), (10.6,13.0,.09), "lake", .6); boat(-7.4,20.4,.6); boat(-9.4,24.0,-.5); boat(-7.8,27.0,.9); boat(-11.6,21.0,.2); R.box((-5.9,20.4,.05), (1.5,.6,.06), "clay", .01)
for x,y,h in ((-6.6,-1.6,.9),(.6,-1.9,.8),(3.2,-.2,1),(4.0,3.2,1.1),(3.4,6.6,.9),(-.7,9.9,.9),(-.9,11.6,.8),(5.2,18.4,.8),(2.5,17.4,.9),(-5.6,18.4,1.1),(-5.4,28.0,1.1),(1.4,20.0,.9),(1.4,26.6,1),(-4.9,17.0,.9)): tree(x,y,h)
for x,y in ((-5.4,-1.7),(-.6,-1.6),(1.6,3.4),(1.5,7.2),(.8,8.9),(6.9,9.0),(7.0,16.4),(5.6,21.6),(-.4,20.0),(-4.6,19.8)): lantern(x,y)
house(-9.2,-3.4,1.9,1.7,1.7,180); house(3.6,-5.6,1.8,1.7,1.0,181); house(6.6,-3.2,1.8,1.7,1.3,182)
SPADS = [(x-1.55*q,y-2.7) for x,y,q in SITE]
pads = [R.cyl((x,y,.095), .42, .03, "ink", "z", 56, .008) for x,y in SPADS]; freeze()
rings = [R.cyl((x,y,.105), .36, .022, "lime", "z", 56, .004) for x,y in SPADS]
def visit(n, z): x, y, q = SITE[n]; return [(x-1.55*q,y-2.7,F+.02),(x-1.35*q,y-1.2,F),(x-.12*q,y,F),(x,y+1.25,z),(x+.85*q,y+.2,F),(x+1.45*q,y-1.3,F),(x+1.55*q,y-2.8,F)]
way = Path([(-8.6,-5.4),(-7.0,-4.6),(-5.6,-2.4)]+visit(0,.26)+[(.4,-1.2),(1.5,2.6),(1.0,7.6)]+visit(1,.52)+[(6.9,10.6),(7.0,17.4),(3.9,20.7)]+visit(2,.98)+[(-4.4,20.6),(-5.6,20.4,.1),(-6.3,20.4,.1)])
A = [way.dist(i) for i in (3,13,23)]; B = [way.dist(i) for i in (6,16,26)]; L = way.len; T = [(3.0,3.5,4.2,5.4),(7.0,7.5,8.2,9.3),(11.0,11.5,12.2,13.3)]
go = smooth_keys([(0,0),(1.2,0)]+[k for i, (a,b,c,e) in enumerate(T) for k in ((a,A[i]),(b,A[i]),(c,B[i]),(e,B[i]))]+[(14.6,L),(END,L)], END, .12); thread = Thread(way, .06); me = Ball(); run1 = smooth_keys([(4.4,0),(5.5,12),(END,12)], END, .15)
suns = [o for o in bpy.data.objects if o.type == "LIGHT"]; bgs = w.node_tree.nodes["Background"].inputs
LIGHT = [ # t, sun direction, energy, colour, sky colour, sky strength
 (0,(.95,.45,-.52),3.6,(1,.70,.45),(.52,.56,.70),.40),(5.8,(.75,.60,-.80),3.6,(1,.85,.66),(.45,.62,.74),.44),(6.8,(-.3,.7,-.75),1.0,(1,.60,.42),(.30,.34,.62),.30),(9.4,(-.95,.40,-.30),.35,(1,.45,.30),(.16,.22,.50),.26),(10.6,(.4,.6,-.8),1.8,(1,.80,.62),(.42,.55,.72),.38),(11.5,(-.55,.65,-1.2),3.4,(1,.96,.88),(.42,.66,.80),.52),(END,(-.70,.62,-1.0),2.7,(1,.93,.82),(.42,.62,.74),.46)]
flat = lambda k: [k[0], *k[1], k[2], *k[3], *k[4], k[5]]; LF = [smooth_keys([(k[0], flat(k)[j]) for k in LIGHT], END, .3) for j in range(1, 12)]
cut = Camera([(0,-7.6,-4.6,2.0,11.2,14,19),(1.4,-7.2,-4.4,2.0,11.0,10,20),(3.0,ax-.6,.0,1.9,12.4,8,22),(4.4,ax,2.4,1.95,11.6,-6,22),(5.4,ax+1.2,.6,1.9,12.6,-10,24),(6.2,1.0,3.8,1.8,13.4,-4,28),(7.1,bx-.7,by-2.2,1.9,12.4,8,23),(8.4,bx,by-.2,1.95,11.6,-6,22),(9.3,bx+1.6,by-1.4,1.9,12.8,0,27),(9.95,6.6,by+2.2,1.7,14.6,-4,38),(10.55,4.6,cy_-4.8,1.6,14.4,0,41),(11.4,cx_+.6,cy_-1.9,1.9,12.4,8,23),(12.4,cx_,cy_-.2,1.95,11.6,8,22),(13.3,cx_-.6,cy_-1.4,1.9,13,2,25),(15.0,-.4,16.2,4.2,57,-6,39),(END,-.4,16.2,4.2,55,-1,38)], END)
def pose(t):
    d = go(t); thread.to(d); js = [(.55,.42,.5)]+[(a+.05,.40,.62) for a,_,_,_ in T]+[(8.3+.42*k,.34,.40) for k in range(3)]; h, sq = hops(t, *js); spin = run1(t)+(9*max(0, min(1.2, t-12.2)))
    me.on(way, min(max(.001, d), L-.001), h, sq, spin, pop(t, .05, .5) if t < 1 else 1)
    for (a,*_), o in zip(T, rings): s = pop(t, a+.3, .4); o.hide_render = s < .01; o.scale = (max(.001, s),)*2+(1,)
    x, y, z, e, r1, g1, b1, r2, g2, b2, st = (f(t) for f in LF); s = suns[0]; s.rotation_euler = Vector((x,y,z)).to_track_quat("-Z","Y").to_euler(); s.data.energy = e; s.data.color = (r1,g1,b1); bgs[0].default_value = (r2,g2,b2,1); bgs[1].default_value = st; cut.set(t)
run(pose)
