# "Wo willst du trainieren?": every wish winds one round of thread onto the spool of its quarter.
exec(open(__import__("os").path.join(__import__("os").path.dirname(__import__("os").path.abspath(__file__)), "welt.py")).read())
END = 17.6; TX, TY = 5.0, 4.8; WIN = (0,TY); F = .16
ground()
TILES = [(-TX,0),(TX,0),(-TX,TY),WIN,(TX,TY),(-TX,2*TY),(0,2*TY),(TX,2*TY)]; PEG = (-1.0,-.75); WISH = [2,1,3,8,2,1,3,1]
R.box((0,-2.0,-.02), (5.6,8.4,.09), "lake", .3); R.box((0,-9.4,-.03), (34,7,.09), "lake", .5)
boat(-.9,-1.4,.5); boat(1.1,-3.0,-.4); boat(-1.2,-5.0,1.0)
minster(TX-1.35,.75,.62)
for n, (x,y) in enumerate(TILES):
    R.box((x,y,.05), (4.7,4.5,.16), "paper", .10); R.box((x,y,.128), (4.5,4.3,.012), "floor", .05); g = random.Random(n+11)
    px, py = x+PEG[0], y+PEG[1]; R.cyl((px,py,.18), .74, .10, "clay", "z", 56, .02); R.cyl((px,py,1.05), .20, 1.8, "clay", "z", 40, .01); R.cyl((px,py,1.98), .50, .10, "clay", "z", 56, .02)
    if n == 3: continue
    for q, (a,b) in enumerate(((-1.5,1.45),(0,1.5),(1.45,1.35))):
        if n == 1 and q == 0: continue
        house(x+a, y+b, 1.05+.25*g.random(), .95, .8+1.5*g.random(), n*7+q)
    if g.random() < .7: house(x+1.55, y-.25, .95, .95, .7+.7*g.random(), n*7+5)
    tree(x+1.75, y-1.6, .75); lantern(x-1.95, y-1.75)
# the studio everybody here wishes for
SX, SY = .55, TY+1.25; R.box((SX,SY,.95), (3.0,1.5,1.65), "clay", .04); R.box((SX,SY,1.80), (3.1,1.6,.08), "paper", .02); sign("WUNSCHSTUDIO", SX, SY-.66, 2.13, .36)
DX = SX+.55; R.box((DX,SY-.77,.62), (.80,.06,1.0), "ink", .02); R.cyl((DX+.26,SY-.82,.62), .035, .06, "lime", "y", 16); [R.box((SX-1.05+.62*i,SY-.76,.95), (.44,.03,.62), "pane", .01) for i in range(2)]; R.box((DX,SY-.95,.15), (1.0,.35,.05), "paper", .01)
tree(-1.85,TY+1.0,1.0); lantern(1.95,TY+.1); tree(2.0,TY-1.7,.8)
freeze()
def ring(x, y, k):  # one round on the spool
    return Thread(Path(circle(x, y, .30+.09*(k % 2), .30+.185*k, 200+40*k), True, 8), .10, lift=0)
SIDE = [(1.45,-1.55),(-2.05,-1.9),(2.0,.35),(.4,-1.95),(-1.95,.55)]; wishes = []
def wish(n, k, a, lap=1.5):
    x, y = TILES[n]; px, py = x+PEG[0], y+PEG[1]; q = SIDE[k % 5]; s = (x+q[0], y+q[1]); an = math.degrees(math.atan2(s[1]-py, s[0]-px)); m = (px+1.35*math.cos(math.radians(an-22)), py+1.35*math.sin(math.radians(an-22)))
    p = Path([(*s,F),(*m,F)]+circle(px, py, 1.02, F, an+18)); wishes.append((n, k, a, lap, p, p.dist(2), Thread(p, .045), Ball(rad=.33 if (n,k) == (3,0) else .27), ring(px, py, k)))
wish(3, 0, 3.6, 1.9); order = []
for n in range(8): order += [(k/WISH[n]+.13*n % 1*.2, n, k) for k in range(WISH[n]) if (n,k) != (3,0)]
for i, (_, n, k) in enumerate(sorted(order)): wish(n, k, 5.55+i*.165)
mark = Thread(rect(WIN[0], WIN[1], 2.28, 2.18, .13), .045, lift=0)
px, py = WIN[0]+PEG[0], WIN[1]+PEG[1]; ask = Path([(px+.45,py+.02,2.05),(px+.95,py+.10,1.55),(px+1.35,py+.05,.55),(px+1.75,py+.0,F),(DX-.02,TY-.45,F),(DX,SY-1.35,F)]); line = Thread(ask, .05); me = Ball(); AL = ask.len
go = smooth_keys([(0,0),(11.0,0),(12.6,AL),(END,AL)], END, .12); quest = group(lambda: word("?", (0,0,0), 1.05, "lime", .10))
FIRST = wishes[0]; H0 = FIRST[4].pos(0)
cut = Camera([(0,.45,TY-.9,1.9,11.4,12,19),(2.6,.30,TY-.8,1.85,11.0,2,22),(4.4,-.1,TY-.7,1.8,10.4,-8,25),(5.5,0,TY-.6,1.8,12,-6,30),(6.9,0,5.0,1.7,36.5,-4,49),(9.5,0,5.0,1.7,35,4,47),(10.9,.1,TY-.3,1.95,11.6,6,21),(13.0,.25,TY-.1,2.0,10.4,-4,16),(14.8,.25,TY-.1,2.7,11.4,-4,14),(END,.25,TY-.1,2.75,11.0,2,14)], END)
def pose(t):
    for n, k, a, lap, p, c, th, ba, ri in wishes:
        x = (t-a)/lap; first = (n,k) == (3,0); d = p.len*(.45*ease(x)+.55*min(1, max(0, x))); pull = ramp(t, a+lap*.62, a+lap+.45); th.to(d, p.len*pull); wound = ramp(t, a+lap*.45, a+lap+.4); ri.to(ri.path.len*wound); ri.ob.scale = (1,1,1)
        on = (0 < x < 1) or (first and x <= 0); ba.show(on)
        if on: h, sq = hops(t, (.7,.40,.45), (1.45,.36,.25), (2.9,.40,.45)) if first and x <= 0 else (0,1); size = pop(t, .05, .5) if first and t < 1 else min(1, max(.05, (1-x)*9)) if first else min(1, max(.02, x*10), max(.02, (1-x)*9)); ba.on(p, min(max(.001, d), p.len-.001), h, sq, 0, size)
    mark.to(mark.path.len*ramp(t, 2.75, 3.75))
    d = go(t); up = pop(t, 10.5, .45); me.show(up > .01); line.to(d); knock = [(12.75+.42*i,.26,.16) for i in range(3)]; h, sq = hops(t, (10.85,.34,.30), *knock)
    if up > .01: p = me.on(ask, min(max(.001, d), AL-.001), h, sq, 0, max(.05, up)); q = max((math.sin(P*min(1, max(0, (t-a)/.26))) for a, _, _ in knock), default=0)
    if up > .01 and t > 12.7: me.root.location.y += .16*q; me.tail.hide_render = True
    s = pop(t, 13.75, .5); quest.scale = (max(.001, s),)*3; quest.location = (DX, SY-1.35, 1.58+.05*math.sin(t*4)); quest.children[0].hide_render = s < .01; cut.set(t)
run(pose)
