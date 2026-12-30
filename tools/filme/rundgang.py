# "Erst umschauen, dann hingehen": the roof lifts off, the thread leads through four rooms, and each room unrolls around the ball.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 17; F = .09; RX, RY = 2.8, 2.15; HX, HY = 5.6, 4.3; WH = 1.25
ground()
R.box((0,0,.02), (2*HX+.2,2*HY+.2,.10), "paper", .03); R.box((0,0,.075), (2*HX-.1,2*HY-.1,.012), "floor", 0)
for n, (sx, sy, rgb) in enumerate(((1,-1,(.20,.15,.10)),(-1,-1,(.07,.12,.15)),(-1,1,(.15,.11,.085)),(1,1,(.075,.085,.16)))): M["boden%d" % n] = mat("boden%d" % n, rgb, .7); R.box((sx*RX,sy*RY,.082), (2*RX-.3,2*RY-.3,.012), "boden%d" % n, 0)  # every room its own floor
def wall(a, b): x, y = (a[0]+b[0])/2, (a[1]+b[1])/2; R.box((x,y,WH/2), (abs(a[0]-b[0])+.14, abs(a[1]-b[1])+.14, WH), "paper", .02)
D = .85
wall((-HX,HY),(HX,HY)); wall((-HX,-HY),(-HX,HY)); wall((HX,-HY),(HX,HY)); wall((-HX,-HY),(RX-D,-HY)); wall((RX+D,-HY),(HX,-HY))   # door on the right in front
wall((0,-HY),(0,-RY-D)); wall((0,-RY+D),(0,RY-D)); wall((0,RY+D),(0,HY)); wall((-HX,0),(-RX-D,0)); wall((-RX+D,0),(HX,0))
# reception, cardio, weights, bikes
R.box((4.75,-1.1,.52), (.75,1.7,.90), "clay", .04); R.box((4.75,-1.1,1.0), (.9,1.85,.06), "paper", .02); tree(5.0,-3.6,.95); R.box((.75,-3.55,.22), (.9,.5,.28), "clay", .05); [R.box((.35+.42*i,-.32,.55), (.38,.40,.92), "paper" if i % 2 else "clay", .015) for i in range(4)]; tree(.55,-3.0,.7)
[treadmill(-4.75,-3.3+1.15*i,P/2) for i in range(3)]; [R.box((-1.0,-1.05-.75*i,.105), (1.2,.55,.03), "limeoff", .01) for i in range(2)]; [R.ball((-.55,-3.3+.62*i,.32), .24, "paper") for i in range(2)]
rack(-4.35,3.35); bench(-1.0,3.3,0); bench(-4.7,1.2,0); [dumbbell(-.6,1.0+.22*i,.16,.08,.34) for i in range(3)]; R.box((-2.55,3.9,.45), (1.5,.40,.05), "grey", .01); [dumbbell(-3.1+.28*i,3.9,.58,.09,.36) for i in range(5)]
[bike(1.0+1.2*i,3.35,P) for i in range(4)]; bike(4.75,1.9,-P/2); bike(4.75,.9,-P/2)
for x, y in [(sx*(HX-.12),sy) for sx in (-1,1) for sy in (-3.4,-1.0,1.0,3.4)]+[(q,HY-.12) for q in (-4.4,-1.4,1.4,4.4)]: R.ball((x,y,1.12), .05, "lamp")
for i, (x,y,a,b,h) in enumerate(((-8.4,-3.0,1.8,1.7,1.6),(-8.6,.2,1.9,1.8,2.7),(-8.5,3.6,1.8,1.8,1.9),(8.4,-3.2,1.8,1.7,2.3),(8.6,.0,1.9,1.8,1.5),(8.5,3.4,1.8,1.8,3.0),(-6.2,7.8,2,1.8,2.8),(-3.2,8.3,1.9,1.7,2.0),(-.2,8.0,1.9,1.7,3.3),(2.8,8.4,1.9,1.7,2.2),(5.9,7.9,2,1.8,2.7),(-8.0,-7.6,1.8,1.7,1.2),(8.2,-7.8,1.8,1.7,1.4),(-11.3,-1.2,1.9,1.9,2.2),(11.4,1.6,1.9,1.9,2.4),(-3.4,-10.4,1.7,1.6,1.0))): house(x,y,a,b,h,i+200)
for x,y,h in ((-6.9,-5.4,1),(6.9,-5.6,1),(-4.6,-6.0,.8),(-1.0,-5.8,.7),(6.7,6.0,.9),(-6.8,6.0,1)): tree(x,y,h)
for x,y in ((1.4,-5.3),(4.3,-5.3),(-2.8,-5.4),(1.2,-7.6)): lantern(x,y)
freeze()
def lid():  # upper walls, windows, roof and sign: the closed house
    z0 = WH; h = 1.15
    for x, y, a, b in ((0,HY,2*HX+.16,.16),(0,-HY,2*HX+.16,.16),(-HX,0,.16,2*HY),(HX,0,.16,2*HY)): R.box((x,y,z0+h/2+.02), (a,b,h), "clay", .02)
    R.box((0,0,z0+h+.10), (2*HX+.4,2*HY+.4,.16), "paper", .04); R.box((-2.6,1.2,z0+h+.35), (2.0,1.4,.36), "clay", .03); R.cyl((3.0,1.6,z0+h+.32), .45, .30, "clay", "z", 32)
    [R.box((-4.7+1.35*i,-HY-.09,z0+.55), (.95,.03,.62), "pane", .01) for i in range(8)]; sign("STUDIO", .6, -HY+.1, z0+h+.72, .80)
top = group(lid)
ROOM = [(RX,-RY),(-RX,-RY),(-RX,RY),(RX,RY)]
way = Path([(1.2,-9.4),(1.9,-7.6),(2.7,-6.2),(RX,-HY-.1,F),(RX,-RY,F),(1.4,-RY,F),(0,-RY,F),(-1.4,-RY,F),(-RX,-RY,F),(-RX,-1.1,F),(-RX,0,F),(-RX,1.1,F),(-RX,RY,F),(-1.4,RY,F),(0,RY,F),(1.4,RY,F),(RX,RY,F)])
S = [way.dist(i) for i in (4,8,12,16)]; W0 = way.dist(2); L = way.len; ST = [(5.6,8.3),(9.15,10.2),(10.95,11.9),(12.6,END)]
go = smooth_keys([(0,W0*.35),(1.3,W0),(4.3,W0)]+[k for (a,b), d in zip(ST, S) for k in ((a,d),(b,d))]+[(END+1,L)], END, .12); thread = Thread(way, .06); me = Ball()
NP, RR = 18, 1.30; pano = []
def picture(i):  # one of the pictures that stand around the ball; together they are the whole room
    g = random.Random(i); R.box((0,0,.33), (.40,.045,.62), "ink", .015); R.box((0,.028,.33), (.35,.012,.56), "paper", 0); R.box((0,-.028,.33), (.35,.012,.56), "lime", 0); R.box((0,.038,.18), (.35,.010,.22), "floor", 0); R.box((g.uniform(-.06,.06),.046,.27+.05*g.random()), (.10+.08*g.random(),.008,.16+.14*g.random()), "clay", 0)
for n, (x,y) in enumerate(ROOM):
    a0 = [-90,0,-90,180][n]; band = Thread(Path(circle(x, y, RR, F, a0), True), .04, lift=0); fr = []
    for i in range(NP):
        a = math.radians(a0+360*(i+.5)/NP); e = group(lambda: picture(i), (x+RR*math.cos(a), y+RR*math.sin(a), F)); e.rotation_euler = (0,0,a+P/2); fr.append((e, list(e.children)))
    pano.append((ST[n][0]+.10, band, fr, (1.5,.8,.75,.75)[n]))
cut = Camera([(0,1.0,-6.2,2.2,12.6,-10,17),(2.6,1.2,-5.6,2.3,13.0,-3,19),(3.4,.4,-3.0,2.4,19,-4,27),(4.4,.3,-1.4,2.3,26,-3,42),(5.6,RX,-RY,1.5,10.8,2,38),(6.6,RX,-RY,1.4,9.4,22,37),(8.2,RX-.2,-RY,1.4,9.4,34,38),(9.3,-RX+.5,-RY+.2,1.6,12.5,10,42),(10.9,-RX+.6,RY-.6,1.6,14,-8,45),(12.4,1.2,.7,1.8,19,-6,48),(13.4,0,-.4,2.6,29.5,-3,49),(14.4,0,-.3,5.3,31,0,45),(END,0,-.3,5.3,30,6,44)], END)
def pose(t):
    d = go(t); thread.to(d); js = [(1.75,.40,.35),(2.95,.44,.70)]+[(a+.06,.40,.45) for a, _ in ST]+[(13.6+.5*i,.40,.35) for i in range(2)]; h, sq = hops(t, *js); p = way.pos(min(d, L-.001)); turn = None
    for a, b in ST:
        if a+.45 < t < min(b, 15)-.05: turn = (t-a-.45)/(min(b, 15)-a-.5)
    if turn is None: me.on(way, min(max(.001, d), L-.001), h, sq)
    else: me.hang(p.copy(), h); p.z += h+.04; me.put(p, d, me.h+2*P*ease(turn), sq)
    up = ramp(t, 3.15, 4.5); top.location = (0, 3.2*up, 16*up*up+.9*math.sin(P*min(1, up*2))*.2); top.rotation_euler = (-.35*up,0,0); [setattr(o, "hide_render", up > .97) for o in top.children]
    for t0, band, fr, dur in pano:
        band.to(band.path.len*ramp(t, t0, t0+dur))
        for i, (e, ch) in enumerate(fr): s = pop(t, t0+.12+dur*.8*i/NP, .35); [setattr(o, "hide_render", s < .01) for o in ch]; e.scale = (max(.001, s),)*3
    cut.set(t)
run(pose)
