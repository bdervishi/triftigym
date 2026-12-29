import bpy, sys, math, random, time
random.seed(4)
W, SPP, OUT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; ONLY = sys.argv[4].split(",") if len(sys.argv) > 4 else None  # which machines get a figure
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; col = sc.collection
def mat(name, rgb, rough=.5, metal=0, emit=0, trans=0, noise=0, nscale=30, coat=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*rgb, 1); b.inputs["Emission Strength"].default_value = emit
    if trans: b.inputs["Transmission Weight"].default_value = trans; b.inputs["IOR"].default_value = 1.05
    if coat: b.inputs["Coat Weight"].default_value = coat
    if noise:
        tc = nt.nodes.new("ShaderNodeTexCoord"); n = nt.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = nscale; n.inputs["Detail"].default_value = 8
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"]); r = nt.nodes.new("ShaderNodeMapRange"); r.inputs["To Min"].default_value = 1 - noise; r.inputs["To Max"].default_value = 1 + noise
        nt.links.new(n.outputs["Fac"], r.inputs["Value"]); h = nt.nodes.new("ShaderNodeHueSaturation"); h.inputs["Color"].default_value = (*rgb, 1)
        nt.links.new(r.outputs["Result"], h.inputs["Value"]); nt.links.new(h.outputs["Color"], b.inputs["Base Color"])
        bu = nt.nodes.new("ShaderNodeBump"); bu.inputs["Strength"].default_value = .12; nt.links.new(n.outputs["Fac"], bu.inputs["Height"]); nt.links.new(bu.outputs["Normal"], b.inputs["Normal"])
    return m
M = dict(
 rubber=mat("rubber", (.045,.05,.055), .75, noise=.5, nscale=90), conc=mat("conc", (.42,.43,.43), .38, noise=.16, nscale=1.6), wall=mat("wall", (.62,.64,.63), .8, noise=.05, nscale=3),
 dark=mat("dark", (.035,.045,.05), .8), ceil=mat("ceil", (.05,.055,.06), .9), black=mat("black", (.015,.016,.018), .38), blackm=mat("blackm", (.02,.021,.023), .3, .6), steel=mat("steel", (.62,.64,.66), .2, 1),
 lime=mat("lime", (.03,.62,.2), .42), teal=mat("teal", (.02,.2,.19), .55), turf=mat("turf", (.03,.3,.09), .95, noise=.45, nscale=160), white=mat("white", (.85,.86,.85), .5),
 led=mat("led", (1,.96,.9), emit=13), ledlime=mat("ledlime", (.05,1,.32), emit=5), ledblue=mat("ledblue", (.08,.2,1), emit=16), ledpink=mat("ledpink", (.75,.1,1), emit=9),
 mirror=mat("mirror", (.86,.89,.88), .015, 1), glass=mat("glass", (.95,1,.99), .0, trans=1), wood=mat("wood", (.42,.24,.11), .45, noise=.3, nscale=9), seat=mat("seat", (.03,.032,.035), .5, coat=.2),
 screen=mat("screen", (.08,.5,.46), .3, emit=1.6), leaf=mat("leaf", (.05,.2,.04), .55), pot=mat("pot", (.7,.68,.64), .7), red=mat("red", (.7,.06,.03), .45), blue=mat("blue", (.03,.12,.5), .45), yellow=mat("yellow", (.85,.55,.03), .45),
 sky=mat("sky", (.72,.84,1), emit=5.5), bwall=mat("bwall", (.03,.04,.09), .6))
def rot(p, a, o): c, s = math.cos(a), math.sin(a); return (o[0]+p[0]*c-p[1]*s, o[1]+p[0]*s+p[1]*c, o[2]+p[2])
class Kit:  # objects placed relative to an origin and a turn
    def __init__(s, o=(0,0,0), a=0): s.o, s.a = o, a
    def box(s, c, d, m, bev=.008, r=(0,0,0)):
        x, y, z = [v/2 for v in d]; me = bpy.data.meshes.new("b"); v = [(i*x, j*y, k*z) for i in (-1,1) for j in (-1,1) for k in (-1,1)]
        me.from_pydata(v, [], [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]); return s._add(me, c, m, r, min(bev, min(d)*.3))
    def cyl(s, c, rad, h, m, axis="z", n=28, bev=.006):
        me = bpy.data.meshes.new("c"); v = []; 
        for k in (-h/2, h/2): v += [(rad*math.cos(2*math.pi*i/n), rad*math.sin(2*math.pi*i/n), k) for i in range(n)]
        me.from_pydata(v, [], [tuple(reversed(range(n))), tuple(range(n, 2*n))] + [(i, (i+1)%n, n+(i+1)%n, n+i) for i in range(n)])
        ob = s._add(me, c, m, {"z":(0,0,0),"x":(0,math.pi/2,0),"y":(math.pi/2,0,0)}[axis], min(bev, h*.3, rad*.3)); 
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
        return ob
    def tube(s, a, b, rad, m):
        from mathutils import Vector
        a, b = Vector(a), Vector(b); d = b-a; ob = s.cyl(tuple((a+b)/2), rad, d.length, m, n=14, bev=0); e = d.to_track_quat("Z","Y").to_euler(); 
        from mathutils import Matrix
        ob.rotation_euler = (Matrix.Rotation(s.a, 3, "Z") @ e.to_matrix()).to_euler(); return ob
    def ball(s, c, rad, m, sq=(1,1,1)):
        import bmesh
        me = bpy.data.meshes.new("s"); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=rad); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = True
        ob = s._add(me, c, m, (0,0,0), 0); ob.scale = sq; return ob
    def _add(s, me, c, m, r, bev):
        from mathutils import Euler, Matrix
        ob = bpy.data.objects.new("o", me); col.objects.link(ob); ob.location = rot(c, s.a, s.o); ob.rotation_euler = (Matrix.Rotation(s.a, 3, "Z") @ Euler(r).to_matrix()).to_euler(); me.materials.append(M[m])
        if bev > .001: b = ob.modifiers.new("b", "BEVEL"); b.width = bev; b.segments = 2; b.limit_method = "ANGLE"
        return ob
    def text(s, t, c, size, m, r, depth=.01, spacing=1.0):
        from mathutils import Euler, Matrix
        cu = bpy.data.curves.new("t", "FONT"); cu.body = t; cu.size = size; cu.extrude = depth; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.offset = size*.012; cu.space_character = spacing
        ob = bpy.data.objects.new("t", cu); col.objects.link(ob); ob.location = rot(c, s.a, s.o); ob.rotation_euler = (Matrix.Rotation(s.a, 3, "Z") @ Euler(r).to_matrix()).to_euler(); cu.materials.append(M[m]); return ob
R = Kit(); P = math.pi
# --- shell
R.box((-9,0,-.05),(6,14,.1),"conc",0); R.box((3,0,-.05),(18,14,.1),"rubber",0); R.box((0,0,4.05),(24.4,14.4,.1),"ceil",0)
R.box((-12.1,0,2),(.2,14.4,4),"wall",0); R.box((12.1,3,2),(.2,8.4,4),"wall",0); R.box((12.1,-4.2,2),(.2,6,4),"bwall",0); R.box((0,7.1,2),(24.4,.2,4),"wall",0)
# south wall with windows
R.box((0,-7.1,.3),(24.4,.2,.6),"dark",0); R.box((0,-7.1,3.65),(24.4,.2,.7),"dark",0); R.box((9.25,-7.1,2),(5.9,.2,4),"bwall",0)
for x in [-12+i*1.53 for i in range(13)]: R.box((x,-7.1,2),(.1,.22,4),"black")
R.box((-3,-7.9,2.2),(19,.02,3.6),"sky",0)
# ceiling: beams, ducts, light bars
for x in range(-10,12,4): R.box((x,0,3.86),(.18,14,.28),"dark")
R.cyl((0,1.55,3.55),.2,23.6,"steel","x"); 
for x in range(-11,12,2): R.cyl((x,1.55,3.55),.215,.05,"steel","x")
def led(x,y,l,ax="x",m="led",z=3.35): d=(l,.07,.05) if ax=="x" else (.07,l,.05); R.box((x,y,z+.04),(d[0]+.02,d[1]+.02,.05),"black"); R.box((x,y,z),d,m,0); [R.tube((x+(o if ax=="x" else 0),y+(o if ax=="y" else 0),z+.05),(x+(o if ax=="x" else 0),y+(o if ax=="y" else 0),4),.006,"black") for o in (-l*.4,l*.4)]
for x in (-10.4,-8.6,-6.8): led(x,1,9,"y")
for i in range(8): led(-4+i*2.2,0,1.9,"y")
for y in (3.2,5.4):
    for x in (-3.6,-.4,2.8,6,9.2): led(x,y,2.6)
for x in (-3.6,-.4,2.8): led(x,-3.4,2.6); led(x,-5.6,2.6)
# colour band and signs
R.box((0,6.985,3.15),(24,.02,.1),"lime",0); R.box((-11.985,0,3.15),(.02,14,.1),"lime",0); R.box((11.985,2.9,3.15),(.02,8,.1),"lime",0); R.box((11.98,2.6,1.55),(.03,8.4,3.1),"teal",0)
R.text("JEDES TRAINING ZÄHLT.",(11.95,2.9,2.7),.44,"white",(P/2,0,-P/2))
# --- entrance
R.box((-9.2,6.95,1.55),(5.4,.06,3.1),"teal",0); 
R.box((-9.2,4.6,.52),(3.4,.7,1.04),"wood",.02); R.box((-9.2,4.55,1.07),(3.6,.86,.06),"white",.015); R.box((-9.2,4.24,.12),(3.3,.02,.05),"ledlime",0)
for i in range(16): R.box((-10.8+i*.213,4.24,.56),(.05,.03,.8),"dark")
R.box((-8.6,4.65,1.33),(.5,.03,.32),"black"); R.box((-8.6,4.67,1.14),(.05,.05,.12),"black"); R.box((-9.9,4.4,1.2),(.2,.02,.28),"screen",.004,(-.3,0,0))
for y in (-4.9,-3.7): R.box((-7.2,y,.5),(1.2,.18,1),"steel",.03); R.box((-7.2,y,1.01),(1.22,.2,.03),"black"); R.box((-7.6,y,1.04),(.16,.12,.03),"ledlime",0)
R.box((-7.2,-4.3,.62),(.03,.9,.72),"glass",.004)
# door
R.box((-11.98,-4.2,1.2),(.06,2.2,2.4),"sky",0); [R.box((-11.94,y,1.2),(.1,.08,2.46),"black") for y in (-5.3,-4.2,-3.1)]; R.box((-11.94,-4.2,2.44),(.1,2.3,.09),"black"); R.box((-10.7,-4.2,.006),(1.8,1.6,.012),"black")
# lounge, lockers
R.box((-11.35,1.2,.24),(.75,2.6,.34),"seat",.06); R.box((-11.72,1.2,.6),(.2,2.6,.5),"seat",.06); R.cyl((-10.2,1.2,.4),.38,.04,"wood"); R.cyl((-10.2,1.2,.2),.03,.4,"black"); R.cyl((-10.2,1.2,.01),.24,.02,"black")
def plant(x,y,h=1.5):
    R.cyl((x,y,.25),.22,.5,"pot")
    for i in range(34):
        a=random.random()*6.28; t=random.uniform(.25,.85); l=random.uniform(.5,1)*h*.6; ex=(x+math.cos(a)*math.sin(t)*l,y+math.sin(a)*math.sin(t)*l,.5+math.cos(t)*l+.2); R.tube((x,y,.45),ex,.006,"leaf"); b=R.ball(ex,.14,"leaf",(.42,1,.08)); b.rotation_euler=(random.uniform(-.7,.7),random.uniform(-.7,.7),a+P/2)
plant(-11.4,3.2); plant(-11.4,-1.1); plant(-6.9,6.3,1.8)
for i in range(7): R.box((-5.6-.0,6.68-.0,1.0),(.02,.5,2.0),"dark") if i==0 else None
# --- treadmills facing the windows (local: runner looks to -y)
def treadmill(x,y,a=0):
    k=Kit((x,y,0),a); k.box((0,.15,.11),(.84,1.75,.18),"black",.03); k.box((0,.2,.205),(.52,1.5,.015),"rubber"); [k.box((s*.36,.15,.21),(.12,1.7,.03),"steel") for s in (-1,1)]
    [k.tube((s*.38,-.62,.15),(s*.36,-.8,1.28),.035,"blackm") for s in (-1,1)]; [k.tube((s*.36,-.78,1.0),(s*.36,-.2,.98),.024,"steel") for s in (-1,1)]; k.box((0,-.82,1.36),(.82,.09,.44),"black",.03,(.3,0,0)); k.box((0,-.765,1.375),(.56,.012,.31),"screen",0,(.3,0,0)); k.box((0,-.6,.24),(.8,.3,.16),"black",.04); k.box((0,-.44,.27),(.4,.01,.05),"lime",0)
for i in range(7): treadmill(-4.7+i*1.28,-5.55)
def bike(x,y,a=0,acc="lime"):
    k=Kit((x,y,0),a); [k.box((0,s,.04),(.52,.08,.07),"blackm",.02) for s in (-.55,.55)]; k.tube((0,-.5,.08),(0,.5,.08),.035,"blackm"); k.cyl((0,-.3,.46),.25,.035,"steel","x",40); k.cyl((0,-.3,.46),.17,.045,"black","x",36); k.tube((0,.4,.1),(0,-.1,.62),.04,acc); k.tube((0,.12,.42),(0,.3,1.0),.03,"steel"); k.tube((0,-.12,.6),(0,-.42,1.02),.032,"steel"); k.tube((0,-.3,.46),(0,-.15,.7),.03,acc)
    k.ball((0,.33,1.03),.13,"seat",(.75,1.05,.38)); k.tube((-.23,-.5,1.1),(.23,-.5,1.1),.018,"black"); [k.tube((s*.2,-.5,1.1),(s*.17,-.72,1.16),.018,"black") for s in (-1,1)]; k.tube((0,-.42,1.0),(0,-.5,1.1),.025,"black"); k.box((0,-.5,1.22),(.2,.02,.13),"screen",0,(.3,0,0)); k.cyl((0,.05,.36),.1,.05,"steel","x"); [k.box((s*.16,.05+s*.12,.36+s*.1),(.09,.1,.02),"black") for s in (-1,1)]
for i in range(5): bike(-3.9+i*1.45,-1.75)
# --- turf with markings
R.box((3.4,0,.008),(16.4,1.9,.016),"turf",0); [R.box((3.4,s*.93,.018),(16.4,.05,.004),"white",0) for s in (-1,1)]
for i in range(15): R.box((-4+i*1.05,0,.018),(.05,1.8 if i%5==0 else .5,.004),"white",0); 
for i in range(1,15): R.text(str(i),(-4.0+i*1.05-.0,.62,.02),.26,"white",(0,0,-P/2),.001)
# sled, boxes, kettlebells, balls along the glass wall
k=Kit((9.6,.0,0),0); [k.box((0,s*.3,.05),(1,.07,.08),"blackm") for s in (-1,1)]; k.box((0,0,.11),(.6,.62,.05),"lime"); k.cyl((0,0,.3),.03,.4,"steel"); [k.cyl((0,0,.17+i*.05),.2,.045,"black") for i in range(3)]; [k.tube((.42,s*.28,.1),(.42,s*.28,1.0),.024,"steel") for s in (-1,1)]
for x,h,m in ((5.0,.6,"wood"),(5.75,.5,"wood"),(6.45,.4,"wood")): R.box((x,-1.42,h/2),(.6,.5,h),m,.01)
def kettle(x,y,m,r=.1): R.ball((x,y,r*.95),r,"black",(1,1,.93)); R.cyl((x,y,r*1.05),r*1.01,.03,m); [R.tube((x+s*r*.62,y,r*1.6),(x+s*r*.5,y,r*2.4),.014,"black") for s in (-1,1)]; R.tube((x-r*.55,y,r*2.4),(x+r*.55,y,r*2.4),.015,"black")
for i,m in enumerate(("yellow","lime","blue","red","white","yellow","lime")): kettle(3.2-i*.33+.6,1.32,m,.085+.006*(i%5))
# --- free weights: mirror, racks, benches
R.box((-1.2,6.97,1.55),(8,.03,2.3),"mirror",0); [R.box((-5.2+i*2,6.955,1.55),(.012,.012,2.3),"dark",0) for i in range(5)]
def dumbbell(x,y,z,r,l,a=0): k=Kit((x,y,z),a); k.cyl((0,0,0),.016,l,"steel","y",12,0); [k.cyl((0,s*(l/2-r*.55),0),r,r*1.05,"black","y",8,.008) for s in (-1,1)]; [k.cyl((0,s*(l/2-.002),0),r*.5,.006,"lime","y",16,0) for s in (-1,1)]
for sx in (-3.7,-1.2,1.3):
    [R.box((sx+s*1.12,6.45,.5),(.07,.55,1.0),"blackm",.01) for s in (-1,1)]
    for t,(z,y) in enumerate(((.3,6.3),(.62,6.45),(.94,6.6))):
        R.box((sx,y,z),(2.2,.36,.03),"steel",.005,(.22,0,0))
        for i in range(9): dumbbell(sx-1.0+i*.25,y,z+.1+.0,.055+.018*(2-t)/2+.002*i,.31)
def bench(x,y,a=0,up=0):
    k=Kit((x,y,0),a); [k.box((0,s*.5,.03),(.55,.07,.05),"blackm") for s in (-1,1)]; k.box((0,0,.2),(.07,1.05,.07),"lime"); [k.tube((0,s*.42,.05),(0,s*.3,.38),.03,"blackm") for s in (-1,1)]
    if up: k.box((0,-.36,.45),(.3,.4,.08),"seat",.03); k.box((0,.28,.72),(.3,.85,.08),"seat",.03,(up,0,0)); k.tube((0,.2,.2),(0,.4,.72),.025,"steel")
    else: k.box((0,0,.44),(.3,1.25,.09),"seat",.03)
bench(-3.6,4.4,.1,.75); bench(-.2,5.0,0); bench(1.7,4.5,-.15,.75); bench(-2.0,2.4,1.5); dumbbell(-.75,4.7,.07,.075,.33,.5); dumbbell(-.72,5.1,.07,.075,.33,.2); dumbbell(1.1,4.1,.07,.075,.33,1); 
# --- racks and cable tower
def plate(k,x,y,z,r,m,t=.045): k.cyl((x,y,z),r,t,m,"x",40,.008); k.cyl((x,y,z),r*.32,t+.006,"steel","x",24,0)
def rack(x,y):
    k=Kit((x,y,0)); [k.box((sx*.6,sy,1.2),(.075,.075,2.4),"blackm",.006) for sx in (-1,1) for sy in (-.55,.55)]; [k.box((sx*.6,0,z),(.075,1.1,.075),"blackm") for sx in (-1,1) for z in (.05,2.37)]; [k.box((0,sy,2.37),(1.2,.075,.075),"lime" if sy<0 else "blackm") for sy in (-.55,.55)]; k.box((0,.55,.05),(1.2,.075,.075),"blackm")
    k.box((0,-.4,.02),(2.5,2.4,.035),"wood",.004); k.cyl((0,-.68,1.32),.014,2.2,"steel","x",16,0); [k.box((s*.6,-.64,1.27),(.08,.14,.05),"steel") for s in (-1,1)]
    for s in (-1,1): plate(k,s*.8,-.68,1.32,.225,"red"); plate(k,s*.85,-.68,1.32,.225,"blue"); plate(k,s*.9,-.68,1.32,.19,"yellow",.035)
    for s in (-1,1):
        for i,(z,r) in enumerate(((.5,.22),(.95,.19),(1.4,.15))): [plate(k,s*(.68+j*.05),.55,z,r,"black") for j in range(3)]
for x in (5.4,8.1,10.8): rack(x,5.9)
R.box((8,6.97,1.4),(7.6,.03,1.9),"mirror",0)
k=Kit((11.35,2.6,0),-P/2)
for s in (-1,1): k.box((s*1.25,0,1.1),(.5,.45,2.2),"blackm",.02); k.box((s*1.25,-.24,.8),(.26,.02,1.2),"steel"); [k.box((s*1.25,-.255,.28+i*.075),(.25,.02,.06),"black",.004) for i in range(13)]; k.tube((s*.95,-.25,.1),(s*.95,-.25,2.2),.02,"steel"); k.tube((s*.95,-.28,1.5),(s*.7,-.6,1.2),.004,"steel"); k.cyl((s*.7,-.6,1.18),.015,.14,"black","x")
k.box((0,0,2.25),(3,.12,.1),"lime")
def machine(x,y,a): # leg press like seat with weight stack
    k=Kit((x,y,0),a); k.box((0,0,.06),(.8,1.7,.08),"blackm",.02); k.box((0,-.65,.95),(.62,.3,1.75),"blackm",.03); k.box((0,-.49,.8),(.34,.02,1.2),"steel"); [k.box((0,-.475,.25+i*.075),(.32,.02,.06),"black",.004) for i in range(12)]; k.box((0,.35,.5),(.46,.44,.1),"seat",.04); k.box((0,.6,.9),(.44,.1,.75),"seat",.04,(-.15,0,0)); k.tube((0,.4,.1),(0,.4,.46),.04,"lime"); [k.tube((s*.33,.5,.75),(s*.33,.05,.8),.022,"steel") for s in (-1,1)]; k.box((0,-.1,.55),(.5,.05,.4),"black",.01,(-.4,0,0)); k.box((0,-.49,1.55),(.5,.02,.14),"lime",.004)
machine(4.9,2.55,P); machine(9.4,2.35,P); 
# --- bike studio: glass front, blue light
R.box((6.45,-4.35,2),(.12,5.5,4),"bwall",0); 
for x in (6.5,7.9,10.6,12): R.box((x,-1.65,2),(.07,.07,4),"black")
R.box((7.2,-1.65,1.6),(1.3,.02,3.1),"glass",0); R.box((11.3,-1.65,1.6),(1.3,.02,3.1),"glass",0); R.box((9.25,-1.65,3.5),(5.6,.1,.9),"bwall",0); R.text("BIKE STUDIO",(9.25,-1.58,3.5),.42,"ledblue",(P/2,0,P),.01,1.1)
R.text("BIKE",(6.37,-4.3,2.35),.95,"ledblue",(P/2,0,-P/2),.02,1.1); R.text("STUDIO",(6.37,-4.3,1.55),.5,"white",(P/2,0,-P/2),.01,1.2); R.box((9.25,-4.4,.012),(5.4,5.2,.024),"wood",0)
for z,m in ((.1,"ledpink"),(3.05,"ledblue")): R.box((11.97,-4.3,z),(.03,5,.04),m,0); R.box((6.53,-4.3,z),(.03,5,.04),m,0); R.box((9.25,-6.97,z),(5.4,.03,.04),m,0)
for x in (7.6,9.25,10.9): led(x,-4.3,4.4,"y","ledblue",3.2)
R.text("RIDE",(9.25,-6.94,2.0),1.05,"ledpink",(P/2,0,P),.02,1.1)
for y in (-3.55,-2.45):
    for x in (7.3,8.15,10.35,11.2): bike(x,y,0,"ledpink" if False else "steel")
for x in (7.7,10.8): bike(x,-4.6,0,"steel")
R.box((9.25,-6.35,.13),(2.0,1.0,.24),"dark",.02); k=Kit((9.25,-6.35,.25),P); 
_o=Kit.__init__; bike.__defaults__; 
sub=Kit((9.25,-6.35,.25),P)
# --- light and world
w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; w.node_tree.nodes["Background"].inputs[0].default_value=(.6,.7,.8,1); w.node_tree.nodes["Background"].inputs[1].default_value=.25
def area(x,y,z,sx,sy,e,rgb=(1,.96,.9)):
    l=bpy.data.lights.new("a","AREA"); l.shape="RECTANGLE"; l.size=sx; l.size_y=sy; l.energy=e; l.color=rgb; o=bpy.data.objects.new("a",l); col.objects.link(o); o.location=(x,y,z); o.visible_camera=False; o.visible_glossy=False
area(-9,0,3.3,4.5,12,170); area(0,-4,3.3,10,4.5,170); area(3,3.8,3.3,15,5,300); area(3,0,3.3,15,1.6,110); area(9.25,-4.3,3.1,4.5,4.5,70,(.12,.25,1)); area(9.25,-6,2.8,4,1.5,26,(.8,.2,1))
# --- render
sc.render.engine="CYCLES"; c=sc.cycles; c.device="CPU"; c.samples=SPP; c.use_adaptive_sampling=True; c.adaptive_threshold=.03; c.use_denoising=True; c.denoiser="OPENIMAGEDENOISE"; c.max_bounces=6; c.diffuse_bounces=3; c.glossy_bounces=4; c.transmission_bounces=6; c.sample_clamp_indirect=4; c.caustics_reflective=False; c.caustics_refractive=False
sc.render.use_persistent_data=True; sc.render.resolution_x=W; sc.render.resolution_y=W//2; sc.render.image_settings.file_format="PNG"; sc.view_settings.view_transform="AgX"; sc.view_settings.look="AgX - Medium High Contrast"; sc.view_settings.exposure=.35

gl=bpy.data.lights.new("g","AREA"); gl.shape="RECTANGLE"; gl.size=2.6; gl.size_y=.35; gl.energy=0.01; gl.color=(.3,1,.6); go=bpy.data.objects.new("g",gl); col.objects.link(go); go.location=(-9.2,6.3,2.3); go.rotation_euler=(P/2,0,0); go.visible_camera=False; go.visible_glossy=False
from mathutils import Vector
# The sample studio seen by a ceiling camera, and one faceless figure per machine, each as its own cut-out for the demo on /coach.
M["body"]=mat("body",(.8,.82,.8),.55); M["shirt"]=mat("shirt",(.93,.36,.12),.6); M["legs"]=mat("legs",(.10,.13,.17),.7)
def limb(k,pts,r,m): [k.tube(a,b,r,m) for a,b in zip(pts,pts[1:])]; [k.ball(p,r*1.02,m) for p in pts]
def runner(x,y):  # looks to -y, on the belt
    k=Kit((x,y,.215)); hip=(0,.12,.93)
    limb(k,[(-.09,.12,.93),(-.1,-.2,.6),(-.1,-.02,.16)],.062,"legs"); limb(k,[(.09,.12,.93),(.1,.2,.52),(.1,.56,.34)],.062,"legs"); k.box((-.1,-.08,.07),(.1,.27,.09),"body",.03,(.12,0,0)); k.box((.1,.62,.27),(.1,.27,.09),"body",.03,(-1.0,0,0))
    k.ball((0,.1,1.0),.15,"legs",(1,.8,.8)); k.ball((0,.05,1.24),.19,"shirt",(1,.72,1.35)); k.ball((0,.03,1.4),.17,"shirt",(1.2,.7,.7)); limb(k,[(-.21,.03,1.43),(-.27,.22,1.2),(-.22,-.05,1.13)],.046,"body"); limb(k,[(.21,.03,1.43),(.28,.02,1.15),(.21,-.24,1.24)],.046,"body"); k.tube((0,.02,1.45),(0,0,1.6),.055,"body"); k.ball((0,-.01,1.7),.115,"body",(.9,1,1.15))
def rider(x,y):  # sits on the bike, hands on the bar
    k=Kit((x,y,0)); limb(k,[(-.1,.3,1.09),(-.13,-.1,.93),(-.15,.1,.5)],.066,"legs"); limb(k,[(.1,.3,1.09),(.13,-.02,.74),(.15,.0,.3)],.066,"legs"); [k.box((s*.15,(.03 if s<0 else -.06),(.43 if s<0 else .24)),(.1,.27,.09),"body",.03) for s in (-1,1)]
    k.ball((0,.3,1.13),.16,"legs",(1.05,.95,.8)); limb(k,[(0,.24,1.22),(0,.02,1.5)],.15,"shirt"); limb(k,[(-.19,.0,1.53),(-.25,-.2,1.32),(-.19,-.48,1.13)],.045,"body"); limb(k,[(.19,.0,1.53),(.25,-.2,1.32),(.19,-.48,1.13)],.045,"body"); k.tube((0,-.02,1.55),(0,-.1,1.68),.055,"body"); k.ball((0,-.13,1.77),.115,"body",(.9,1,1.15))
MACHINES={f"l{i+1}":("t",-4.7+(i+1)*1.28,-5.55) for i in range(5)}; MACHINES.update({f"b{i+1}":("b",-3.9+(i+1)*1.45,-1.75) for i in range(3)})
from bpy_extras.object_utils import world_to_camera_view as see
cam=bpy.data.cameras.new("c"); cam.lens=29; cam.sensor_fit="HORIZONTAL"; co=bpy.data.objects.new("c",cam); col.objects.link(co); co.location=(-.95,1.2,3.12); co.rotation_euler=(Vector((-.95,-3.9,.5))-co.location).to_track_quat("-Z","Y").to_euler(); sc.camera=co
sc.render.resolution_x=int(1400*W/100); sc.render.resolution_y=int(1320*W/100); bpy.context.view_layer.update()
flat=lambda pts:[(round(v.x*100,1),round(100-v.y*100,1)) for v in (see(sc,co,Vector(p)) for p in pts)]
for n,(kind,x,y) in MACHINES.items():
    a,b,c=(.44,-.95,.95) if kind=="t" else (.36,-.8,.72); print("ZONE",n,flat([(x-a,y+b,0),(x+a,y+b,0),(x+a,y+c,0),(x-a,y+c,0)]),"TOP",flat([(x,y+(-.8 if kind=="t" else -.5),1.62 if kind=="t" else 1.35)]),flush=True)
def shoot(name): t=time.time(); sc.render.filepath=f"{OUT}/{name}.png"; bpy.ops.render.render(write_still=True); print("DONE",name,round(time.time()-t,1),flush=True)
if ONLY is None or "leer" in ONLY: shoot("leer")
if ONLY is not None and "alle" in ONLY: [(runner if k=="t" else rider)(x,y) for k,x,y in MACHINES.values()]; shoot("alle"); sys.exit()
for n,(kind,x,y) in MACHINES.items():
    if ONLY and n not in ONLY: continue
    old=set(bpy.data.objects); (runner if kind=="t" else rider)(x,y); mine=[o for o in bpy.data.objects if o not in old]; bpy.context.view_layer.update()
    pts=[see(sc,co,o.matrix_world@Vector(c)) for o in mine for c in o.bound_box]; m=.02
    r=sc.render; r.use_border=True; r.use_crop_to_border=True; r.border_min_x=max(0,min(p.x for p in pts)-m); r.border_max_x=min(1,max(p.x for p in pts)+m); r.border_min_y=max(0,min(p.y for p in pts)-m*2); r.border_max_y=min(1,max(p.y for p in pts)+m)
    shoot(n); print("BOX",n,[round(v*100,3) for v in (r.border_min_x,1-r.border_max_y,r.border_max_x-r.border_min_x,r.border_max_y-r.border_min_y)],flush=True)
    r.use_border=False; [bpy.data.objects.remove(o,do_unlink=True) for o in mine]
