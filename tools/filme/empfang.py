# "Check-in, der von selbst läuft": the thread runs around the tablet like a clock hand, and every round brings a new code.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 17; F = .09; TXX, TYY, TZ, TW, TH = -1.15, -1.2, 2.05, 2.5, 3.3; PADX, PADY = 1.45, -1.55
ground(); hall(2.6, 9.0); sign("EMPFANG", 0, 5.8, 2.32, .62)
treadmill(-3.1,4.3,P); treadmill(-1.5,4.3,P); bike(.1,4.2,P); bike(1.5,4.2,P); bench(3.2,3.9,0); rack(3.2,1.9)
for i, (x,y,a,b,h) in enumerate(((-6.5,.2,1.7,1.7,2.2),(-6.6,3.4,1.7,1.8,1.5),(6.5,.3,1.7,1.7,1.6),(6.6,3.5,1.7,1.8,2.7),(-4.6,8.0,1.9,1.7,2.6),(-1.6,8.4,1.8,1.6,1.9),(1.5,8.2,1.9,1.7,3.1),(4.6,8.0,1.8,1.7,2.1),(-6.4,-3.4,1.7,1.7,1.4),(6.5,-3.2,1.7,1.7,2.2),(-9.4,1.6,1.8,1.9,3.0),(9.4,1.8,1.8,1.9,2.0),(-7.4,-7.6,1.8,1.7,1.3),(7.6,-7.4,1.8,1.7,1.5))): house(x,y,a,b,h,i+240)
for x,y,h in ((-4.7,-3.2,1),(4.9,-1.9,1),(-4.4,-6.2,.8),(4.6,-5.6,.9)): tree(x,y,h)
for x,y in ((-3.4,-4.4),(3.6,-4.2),(-1.2,-6.9),(4.9,-.3)): lantern(x,y)
R.box((TXX,TYY+.12,.08), (2.7,.95,.14), "clay", .04); R.box((TXX,TYY,TZ), (TW,.17,TH), "ink", .09); R.box((TXX,TYY-.085,TZ), (TW-.18,.03,TH-.18), "sign", .04); word("Einchecken", (TXX-TW/2+.24,TYY-.115,TZ+TH/2-.40), .30, "ink", .008, align="LEFT")
pad = R.cyl((PADX,PADY,.03), .86, .06, "ink", "z", 64, .01); freeze()
# the code: a grid of tiles, some of which turn over whenever the thread has been round once
N = 13; CELL = .150; QZ = TZ-.24; CODES = 8
def fixed(i, j):
    for a, b in ((0,N-5),(N-5,N-5),(0,0)):
        u, v = i-a, j-b
        if -1 <= u <= 5 and -1 <= v <= 5: return 0 <= u <= 4 and 0 <= v <= 4 and (u in (0,4) or v in (0,4) or (u,v) == (2,2))
    return None
rnd = random.Random(21); PAT = [{(i,j): fixed(i,j) if fixed(i,j) is not None else rnd.random() < .5 for i in range(N) for j in range(N)} for _ in range(CODES)]
tiles = {}
for i in range(N):
    for j in range(N): tiles[i,j] = R.box((TXX+(i-(N-1)/2)*CELL, TYY-.115, QZ+(j-(N-1)/2)*CELL), (CELL*.96,.03,CELL*.96), "ink", .006)
edge = [(0,-1),(.86,-1),(1,-.90),(1,0),(1,.90),(.86,1),(0,1),(-.86,1),(-1,.90),(-1,0),(-1,-.90),(-.86,-1)]; hand = Thread(Path([(TXX+u*(TW/2+.02), TYY-.10, TZ-v*(TH/2+.02)) for u, v in edge], True, 12), .055, lift=-.022)
CH = [3.3,5.1,6.9,8.7,10.5,12.3]; ROUND = 1.8  # a new code each time
# the old photograph
photo = group(lambda: (R.box((0,0,0), (.92,.05,1.12), "ink", .03), R.box((0,-.03,.02), (.84,.02,1.02), "clay", 0), [R.box(((i-6)*.056,-.045,(j-6)*.056-.05), (.054,.012,.054), "ink", 0) for (i,j), v in PAT[0].items() if v]))
ring = {m: R.cyl((PADX,PADY,.075), .76, .03, m, "z", 64, .004) for m in ("lime","amber")}
old = Path([(4.4,-8.4),(3.2,-6.0),(2.0,-3.9),(PADX,PADY,.08)]); IN = Path([(PADX,PADY,.08),(1.6,.2,F),(1.2,1.8,F),(.35,2.8,F),(.1,4.05,.98)])
goin = smooth_keys([(0,0),(6.2,0),(7.05,old.len),(END,old.len)], END, .10); late = Ball("busy"); new = Ball(); on = smooth_keys([(0,0),(9.75,0),(10.7,IN.len),(END,IN.len)], END, .12); inside = Thread(IN, .05)
FROM = [[(-5.4,-8.6),(-2.6,-6.2),(.2,-4.2)],[(5.6,-6.8),(4.0,-4.9),(2.5,-3.2)],[(.4,-9.6),(.8,-6.8),(1.0,-4.0)],[(-6.2,-5.6),(-3.0,-4.6),(.0,-3.4)]]
TO = [[(1.3,.1,F),(-.2,1.6,F),(-1.5,2.7,F),(-1.5,4.15,.26)],[(1.7,.2,F),(1.7,1.8,F),(1.5,2.9,F),(1.5,4.05,.98)],[(1.2,.0,F),(-1.6,1.3,F),(-3.0,2.6,F),(-3.1,4.15,.26)],[(1.9,.1,F),(2.0,1.6,F),(2.2,3.2,F),(3.2,3.9,.52)]]; guests = []
for i in range(4):
    p = Path(FROM[i]+[(PADX,PADY,.08)]+TO[i]); a = 10.75+i*.62; c = p.dist(3); guests.append((i, a, p, smooth_keys([(8.9+i*.35,0),(a,c),(a+.38,c),(a+1.35,p.len),(END,p.len)], END, .12), Thread(p, .05), Ball(), smooth_keys([(a+1.4,0),(END,9*max(.1, END-a-1.4))], END, .2)))
staff = Ball("sign"); SP = Path([(-3.6,.6,F),(-3.0,.3,F),(-1.6,.5,F),(.6,1.0,F),(2.0,2.6,F),(2.35,3.5,F)]); help_ = smooth_keys([(0,0),(9.4,0),(12.4,SP.len),(END,SP.len)], END, .2)
GREEN = [9.35]+[a+.12 for _, a, *_ in guests]
cut = Camera([(0,TXX+.25,-1.4,2.75,8.6,-16,8),(2.6,TXX+.2,-1.4,2.75,8.2,-6,9),(5.7,TXX+.2,-1.4,2.75,8.0,6,9),(6.8,.05,-1.6,2.55,12.2,8,16),(9.2,.10,-1.5,2.5,11.8,0,17),(10.6,.2,-.4,2.3,13.8,-6,24),(12.6,0,.7,2.3,17.6,-3,32),(13.8,0,.6,4.1,20,0,31),(END,0,.6,4.2,19.2,6,30)], END)
def pose(t):
    k = sum(t >= c for c in CH)
    for (i,j), o in tiles.items():
        a, b = PAT[max(0, k-1)][i,j], PAT[k][i,j]; x = min(1, max(0, (t-CH[k-1]-(i+N-1-j)*.018)/.26)) if k else 1; s = (a if x < .5 else b)*(abs(math.cos(P*x)) if a != b else 1); s = s*pop(t, .25+(i+N-1-j)*.022, .35) if t < 1.6 else s; o.hide_render = s < .03; o.scale = (max(.02, s),1,max(.02, s))
    x = (t-(CH[k-1] if k else CH[0]-ROUND))/ROUND; last = k == len(CH); hand.to(hand.path.len*(1 if last and x > 1 else min(1, max(0, x))))
    d = goin(t); swap = 9.2; h, sq = hops(t, (7.1,.36,.30), (9.02,.44,.75)); shake = .38*math.sin((t-7.55)*17)*math.exp(-(t-7.55)*2.2) if 7.55 < t < 9 else 0
    late.show(6.15 < t < swap); new.show(t >= swap)
    if t < swap: p = late.on(old, min(max(.001, d), old.len-.001), h, sq, 0, min(1, max(.05, (t-6.15)*5))); late.root.rotation_euler = (0,0,shake)
    else: e = on(t); new.on(IN, min(max(.001, e), IN.len-.001), h if e < .05 else 0, sq if e < .05 else 1, 9*max(0, t-10.8)); inside.to(e)
    if t < swap: inside.to(0)
    fall = ramp(t, 8.25, 8.85); q = old.pos(min(d, old.len)); photo.location = (q.x+.10*fall+.95*fall, q.y-.30-.75*fall, q.z+1.45+h-1.32*fall); photo.rotation_euler = (-1.45*fall, .5*fall*(1-fall), shake*1.2+.5*fall); v = 6.15 < t < 10.3; s = min(1, max(.01, (t-6.15)*5))*(1-ramp(t, 9.6, 10.3)); photo.scale = (max(.01, s),)*3; [setattr(o, "hide_render", not v) for o in photo.children]
    am = pop(t, 7.45, .35)*(1-ramp(t, 8.6, 8.9)); ring["amber"].hide_render = am < .02; ring["amber"].scale = (max(.02, am),)*2+(1,)
    lg = max([g for g in GREEN if t >= g], default=-9); gs = .55+.45*pop(t, lg, .3) if lg > 0 else 0; ring["lime"].hide_render = lg < 0; ring["lime"].scale = (max(.02, gs),)*2+(1,)
    for i, a, p, f, th, ba, spin in guests:
        e = f(t); th.to(e); ba.show(e > .3)
        if e > .3: h2, s2 = hops(t, (a+.02,.32,.5), *([(a+1.6+.62*z,.42,.4) for z in range(8)] if i == 3 else [])); ba.on(p, min(e, p.len-.001), h2, s2, 0 if i == 3 else spin(t), min(1, e))
    e = help_(t); h3, s3 = hops(t, (13.0,.4,.3), (14.2,.4,.3)); staff.on(SP, min(max(.001, e), SP.len-.001), h3, s3); cut.set(t)
run(pose)
