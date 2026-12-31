import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
const q = new URLSearchParams(location.search), W = +q.get("w"), H = +q.get("h"), HOCH = H > W, V3 = THREE.Vector3;
const cl = x => Math.min(1, Math.max(0, x)), seg = (t, a, b) => cl((t - a) / (b - a)), io = x => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2, out = x => 1 - (1 - x) ** 3, mix = (a, b, x) => a + (b - a) * x;
const back = x => { const c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; }, puls = (t, a, d) => t < a ? 0 : Math.exp(-(t - a) / d);
let s0 = 9; const rnd = () => { s0 |= 0; s0 = s0 + 0x6D2B79F5 | 0; let t = Math.imul(s0 ^ s0 >>> 15, 1 | s0); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, rr = (a, b) => a + (b - a) * rnd();

const R = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); R.setSize(W, H); document.body.append(R.domElement); R.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color("#070b09"); const cam = new THREE.PerspectiveCamera(30, W / H, .1, 300);
const VIEW = HOCH ? 11.6 : 16.6, DIST = VIEW / (2 * Math.tan(15 * Math.PI / 180) * W / H); // visible width at z=0

// studio lights, seen as reflections
const es = new THREE.Scene(), panel = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
es.background = new THREE.Color("#0c1210"); panel(0, 9, 5, 12, 3, "#ffffff", 9); panel(-10, 2, 4, 2, 10, "#dffcee", 7); panel(10, -1, 5, 2, 10, "#35df89", 6); panel(0, -8, 6, 14, 2, "#0c9c87", 3); panel(0, 1, 13, 12, 7, "#ffffff", .55);
scene.environment = new THREE.PMREMGenerator(R).fromScene(es, .02).texture;
const key = new THREE.DirectionalLight("#ffffff", 1.1); key.position.set(-3, 6, 9); scene.add(key); const glow = new THREE.PointLight("#35df89", 0, 30, 1.6); scene.add(glow);

// shapes from the real logo file
const U = { uSweep: { value: -99 }, uWipe: { value: 99 }, uHeat: { value: 0 } };
function material(wipe) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .3, metalness: .05, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: .6 });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aG; varying float vG; varying vec3 vW;").replace("#include <project_vertex>", "#include <project_vertex>\nvG = aG; vW = (modelMatrix * vec4(transformed, 1.)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vG; varying vec3 vW; uniform float uSweep, uWipe, uHeat;")
      .replace("#include <color_fragment>", `vec3 farbe = vG < -.5 ? vec3(.913,.938,.930) : pow(mix(vec3(.208,.875,.537), vec3(.047,.612,.529), clamp(vG,0.,1.)), vec3(2.2)); ${wipe ? "if (vW.x > uWipe) discard;" : ""} diffuseColor.rgb = farbe * .42;`)
      .replace("#include <emissivemap_fragment>", `float vorn = smoothstep(.55, .95, abs(normalize(vNormal).z)); totalEmissiveRadiance = farbe * mix(.10, .72, vorn);
        float d = vW.x + vW.y * .45 - uSweep; totalEmissiveRadiance += (vec3(1.) * exp(-d*d*9.) * 1.5 + vec3(.2,.9,.55) * exp(-d*d*1.2) * .35);
        ${wipe ? "totalEmissiveRadiance += vec3(.25,1.,.6) * 5. * exp(-(uWipe - vW.x) * 3.2);" : "totalEmissiveRadiance += (vG < -.5 ? vec3(.3,.8,.55) : vec3(.35,1.3,.8)) * uHeat;"}`); };
  m.customProgramCacheKey = () => "w" + wipe; return m;
}
const MAT = material(false), MATW = material(true), Z = 100;
function solid(shapes, depth, bevel, cx, cy, box, mat = MAT) { // box = gradient box [x0,y0,x1,y1] in file units, or null for the plain colour
  const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 20 }), p = g.attributes.position, a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { a[i] = box ? ((p.getX(i) - box[0]) / (box[2] - box[0]) + (p.getY(i) - box[1]) / (box[3] - box[1])) / 2 : -1; p.setXYZ(i, (p.getX(i) - cx) / Z, -(p.getY(i) - cy) / Z, (depth / 2 - p.getZ(i)) / Z); }
  const ix = []; for (let i = 0; i < p.count; i += 3) ix.push(i, i + 1, i + 2); g.setIndex(ix); // y and z both turned: winding stays right
  g.setAttribute("aG", new THREE.BufferAttribute(a, 1)); g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}
const data = new SVGLoader().parse(await (await fetch("logo.svg")).text()), teile = data.paths.filter(p => p.userData.style.stroke === undefined || p.userData.style.stroke === "none" || !p.userData.style.strokeWidth || p.userData.style.strokeWidth < 5).map(p => { const sh = SVGLoader.createShapes(p), b = new THREE.Box2(); sh.forEach(s => s.getPoints(12).forEach(v => b.expandByPoint(v))); return { sh, b, grad: String(p.userData.style.fill).includes("url") }; }).filter(p => p.sh.length && !p.b.isEmpty());
const box = b => [b.min.x, b.min.y, b.max.x, b.max.y], IC = [190.5, 127.5], WC = [885.5, 162];
const icon = new THREE.Group(), wort = new THREE.Group(), klein = [new THREE.Group(), new THREE.Group(), new THREE.Group()]; scene.add(icon, wort); const platten = [], buch = []; let karte;
for (const t of teile) { const c = t.b.getCenter(new THREE.Vector2());
  if (c.x < 400) { const m = solid(t.sh, t.grad ? 46 : (c.x < 45 || c.x > 340 ? 60 : 92), t.grad ? 7 : 10, c.x, c.y, t.grad ? box(t.b) : null); m.userData.p = new V3((c.x - IC[0]) / Z, -(c.y - IC[1]) / Z, 0); icon.add(m); if (t.grad) karte = m; else platten.push(m); }
  else if (c.y < 215) { const m = solid(t.sh, 30, 4, WC[0], WC[1], null, MATW); wort.add(m); buch.push(t); }
  else { const i = c.x < 730 ? 0 : c.x < 960 ? 1 : 2, m = solid(t.sh, 5, .7, WC[0], WC[1], t.grad ? box(t.b) : null); klein[i].add(m); } }
platten.sort((a, b) => a.userData.p.x - b.userData.p.x);
klein.forEach(k => { const c = new THREE.Box3().setFromObject(k).getCenter(new V3()); k.children.forEach(m => m.geometry.translate(-c.x, -c.y, 0)); k.userData.p = c; wort.add(k); });
const strahl = [[198, 14, 198, 56], [131, 44, 157, 70], [264, 44, 239, 70]].map(([x, y, u, v]) => { const L = Math.hypot(u - x, v - y), s = new THREE.Shape(); s.absarc(0, 0, 9, 0, Math.PI, true); s.lineTo(-9, -L); s.absarc(0, -L, 9, Math.PI, Math.PI * 2, false); s.closePath();
  const sh = new THREE.Shape(); sh.moveTo(-9, 0); sh.lineTo(-9, -L); sh.absarc(0, -L, 9, Math.PI, 2 * Math.PI, false); sh.lineTo(9, 0); sh.absarc(0, 0, 9, 0, Math.PI, false);
  const m = solid([sh], 22, 4, 0, 0, [-9, -L - 9, 9, 9]), a = m.geometry.attributes.aG, p = m.geometry.attributes.position, wi = Math.atan2(x - u, -(y - v)); // place the gradient over all three rays, as in the file
  for (let i = 0; i < p.count; i++) { const lx = p.getX(i) * Z, ly = -p.getY(i) * Z, c = Math.cos(wi), si = Math.sin(wi), X = u + lx * c - ly * si, Y = v + lx * si + ly * c; a.setX(i, ((X - 131) / 133 + (Y - 14) / 56) / 2); }
  m.userData.p = new V3((u - IC[0]) / Z, -(v - IC[1]) / Z, 0); m.rotation.z = -wi; icon.add(m); return m; });

// where things stand
const I0 = HOCH ? { p: new V3(0, .2, 0), s: 2.05 } : { p: new V3(0, -.1, 0), s: 1.85 }, I1 = HOCH ? { p: new V3(0, 2.15, 0), s: 1.7 } : { p: new V3((IC[0] - 674) / Z, -(IC[1] - 140) / Z, 0), s: 1 };
const WP = HOCH ? new V3(0, -1.55, 0) : new V3((WC[0] - 674) / Z, -(WC[1] - 140) / Z, 0), WS = 1; wort.position.copy(WP);
const T = { karte: 1.5, innen: 2, aussen: 2.25, strahl: 3, wort: 3.95, wortE: 4.75, k: [5, 5.5, 6], ende: 6.5 };

// threads of light
const addMat = o => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
const kw = 1.57 / 2 * I0.s, kh = .5 * I0.s, kx = karte.userData.p.x * I0.s + I0.p.x, ky = karte.userData.p.y * I0.s + I0.p.y, r0 = .21 * I0.s, rand = [];
{ const s = new THREE.Shape(); s.moveTo(0, -kh); s.lineTo(kw - r0, -kh); s.absarc(kw - r0, -kh + r0, r0, -Math.PI / 2, 0); s.lineTo(kw, kh - r0); s.absarc(kw - r0, kh - r0, r0, 0, Math.PI / 2); s.lineTo(-kw + r0, kh); s.absarc(-kw + r0, kh - r0, r0, Math.PI / 2, Math.PI); s.lineTo(-kw, -kh + r0); s.absarc(-kw + r0, -kh + r0, r0, Math.PI, Math.PI * 1.5); s.lineTo(0, -kh); s.getSpacedPoints(120).forEach(p => rand.push(new V3(p.x + kx, p.y + ky, .25))); }
const faeden = [0, 1, 2].map(i => { const pts = [], n = 150; for (let k = 0; k <= n; k++) { const x = k / n, a = -Math.PI / 2 + (1 - x) * Math.PI * (3.6) + i * 2.1 * (1 - x), r = 9.5 * (1 - x) ** 1.35; pts.push(new V3(kx + Math.cos(a) * r, ky - (i ? 0 : kh) * x + Math.sin(a) * r * .62, -16 * (1 - x) ** 2 + 3 * Math.sin(x * Math.PI) + .25)); }
  const vor = pts.length - 1; if (!i) pts.push(...rand.slice(1)); const c = new THREE.CatmullRomCurve3(pts), S = 900, g = new THREE.TubeGeometry(c, S, i ? .022 : .045, 8), u = { a: { value: 0 }, b: { value: 0 }, k: { value: 1 }, f: { value: new THREE.Color(...(i ? [.25, 1.4, 1.1] : [.55, 3.4, 1.8])) } };
  // the head's place on the tube at time t: spiral until 1.0, once around the card until 1.45
  const L = c.getLengths(2000), sp = L[Math.round(vor / (pts.length - 1) * 2000)] / L[2000];
  const m = new THREE.Mesh(g, addMat({ uniforms: u, vertexShader: "varying float x; void main(){ x = uv.x; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: "varying float x; uniform float a,b,k; uniform vec3 f; void main(){ if (x>b||x<a) discard; float h = smoothstep(a,b,x); gl_FragColor = vec4(f*(.25+h*h*1.3)*k, 1.); }" })); scene.add(m);
  const kopf = t => i ? io(seg(t, .12 * i, 1.12 + .05 * i)) ** .8 : t < 1 ? sp * seg(t, 0, 1) ** 1.25 : mix(sp, 1, io(seg(t, 1, 1.45))); return { c, u, m, sp, kopf, i }; });

// sparks: streaks on ballistic paths, everything a function of time
const FU = { t: { value: 0 }, asp: { value: W / H } }, fu = { o: [], v: [], z: [], f: [], e: [] };
function funken(n, t0, o, v, col, w = .02, life = [.4, 1], grav = 1) { for (let i = 0; i < n; i++) { const O = o(i), D = v(i), z = [t0 instanceof Function ? t0(i) : t0, rr(...life), w * rr(.5, 1.5), grav], c = col instanceof Function ? col(i) : col; for (const [e, s] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) { fu.o.push(O.x, O.y, O.z); fu.v.push(D.x, D.y, D.z); fu.z.push(...z); fu.f.push(...c); fu.e.push(e, s); } } }
const dir = (k, zk = 1) => { const a = rr(0, 6.283), b = Math.acos(rr(-1, 1)); return new V3(Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), Math.cos(b) * zk).multiplyScalar(k); }, GR = [.4, 2.6, 1.4], WE = [2.4, 2.6, 2.4], TE = [.15, 1.6, 1.4], any = () => [GR, GR, WE, TE][rnd() * 4 | 0];
{ const n = 420, zt = [...Array(n)].map(() => rr(.05, 1.45)); funken(n, i => zt[i], i => faeden[0].c.getPointAt(Math.min(1, faeden[0].kopf(zt[i]))), () => dir(rr(.3, 2.2)), any, .016, [.3, .9], .5); }
funken(520, T.karte, () => new V3(kx + rr(-kw, kw), ky + rr(-kh, kh), .2), () => dir(rr(2, 15), .7), any, .022, [.4, 1.2], .8);
const px = i => new V3(platten[i].userData.p.x * I0.s + I0.p.x, platten[i].userData.p.y * I0.s + I0.p.y, 0);
for (const [i, t0, s, n] of [[1, T.innen, 1, 260], [2, T.innen, -1, 260], [0, T.aussen, 1, 170], [3, T.aussen, -1, 170]]) funken(n, t0, () => px(i).add(new V3(s * .3 * I0.s, rr(-.8, .8) * I0.s, rr(-.3, .4))), () => new V3(rr(-5, 5) - s * 2, rr(-3, 9), rr(-2, 7)), () => rnd() < .6 ? WE : GR, .022, [.3, 1], 1.6);
strahl.forEach((m, i) => { const d = new V3(Math.sin(-m.rotation.z), Math.cos(m.rotation.z), 0), o = m.userData.p.clone().multiplyScalar(I0.s).add(I0.p); funken(260, T.strahl + i * .12, () => o.clone().addScaledVector(d, .7), () => d.clone().multiplyScalar(rr(3, 16)).add(dir(rr(0, 2.4))), any, .024, [.5, 1.4], .9); });
klein.forEach((k, i) => { const o = k.userData.p.clone().add(WP); funken(130, T.k[i], () => o.clone().add(new V3(rr(-1.1, 1.1), rr(-.15, .15), 0)), () => new V3(rr(-4, 4), rr(-3, 4), rr(0, 4)), i === 1 ? GR : () => rnd() < .5 ? WE : GR, .013, [.25, .7], 1); });
funken(900, T.ende, () => new V3(rr(-.5, .5) * VIEW * .8, (HOCH ? .4 : 0) + rr(-.4, .4), -.5), () => dir(rr(3, 17), .8), any, .022, [.5, 1.6], .7);
{ const g = new THREE.BufferGeometry(); for (const [n, k, s] of [["position", "o", 3], ["v", "v", 3], ["z", "z", 4], ["f", "f", 3], ["e", "e", 2]]) g.setAttribute(n, new THREE.Float32BufferAttribute(fu[k], s));
  const m = new THREE.Mesh(g, addMat({ side: 2, uniforms: FU, vertexShader: `attribute vec3 v,f; attribute vec4 z; attribute vec2 e; uniform float t,asp; varying vec3 c; varying vec2 q;
    vec3 ort(float s){ float k = 2.6; return position + v*(1.-exp(-k*s))/k + vec3(0.,-2.6*z.w*s*s,0.); }
    void main(){ float s = t-z.x, l = s/z.y; if (s<0.||l>1.) { gl_Position = vec4(2.,2.,2.,1.); return; } vec4 a = projectionMatrix*viewMatrix*vec4(ort(max(0.,s-.055)),1.), b = projectionMatrix*viewMatrix*vec4(ort(s+.004),1.);
      vec2 d = (b.xy/b.w-a.xy/a.w)*vec2(asp,1.); float L = length(d); d = L>1e-5 ? d/L : vec2(1.,0.); vec2 n = vec2(-d.y,d.x); vec4 p = e.x<.5 ? a : b; float w = z.z*${(420 * DIST * Math.min(W, H) / H / 1080).toFixed(3)}*(1.-l*.6); vec2 o = n*e.y*w + d*(e.x*2.-1.)*w; p.xy += o/vec2(asp,1.);
      c = 1.5*f*(1.-l)*(1.-l)*(.75+.25*sin(t*50.+z.y*90.)); q = vec2(e.y, e.x); gl_Position = p; }`, fragmentShader: "varying vec3 c; varying vec2 q; void main(){ float a = 1.-q.x*q.x; gl_FragColor = vec4(c*a*(.15+q.y), 1.); }" })); m.frustumCulled = false; scene.add(m); }

// dust that flies out of the rays and becomes the word
const X0 = WP.x + (427 - WC[0]) / Z, X1 = WP.x + (1345 - WC[0]) / Z, wipe = t => mix(X0 - .2, X1 + .3, seg(t, T.wort, T.wortE)) + Math.max(0, t - T.wortE) * 9;
{ const N = 15000, tri = []; let A = 0; for (const b of buch) { const g = new THREE.ShapeGeometry(b.sh, 14), p = g.attributes.position, ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const v = [0, 1, 2].map(k => new THREE.Vector2(p.getX(ix[i + k]), p.getY(ix[i + k]))), a = Math.abs((v[1].x - v[0].x) * (v[2].y - v[0].y) - (v[2].x - v[0].x) * (v[1].y - v[0].y)) / 2; A += a; tri.push([A, v]); } }
  const P = [], s = [], w = []; for (let i = 0; i < N; i++) { const a = rnd() * A, [, v] = tri.find(x => x[0] >= a); let r = rnd(), u = rnd(); if (r + u > 1) { r = 1 - r; u = 1 - u; } P.push(WP.x + (v[0].x + (v[1].x - v[0].x) * r + (v[2].x - v[0].x) * u - WC[0]) / Z, WP.y - (v[0].y + (v[1].y - v[0].y) * r + (v[2].y - v[0].y) * u - WC[1]) / Z, .16); s.push(rnd(), rnd(), rnd()); w.push(i % 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("s", new THREE.Float32BufferAttribute(s, 3)); g.setAttribute("w", new THREE.Float32BufferAttribute(w, 1));
  const O = strahl.map(m => m.userData.p.clone().multiplyScalar(I0.s).add(I0.p).add(new V3(Math.sin(-m.rotation.z), Math.cos(m.rotation.z), 0)));
  const m = new THREE.Points(g, addMat({ uniforms: { ...FU, O: { value: O }, X: { value: new THREE.Vector2(X0, X1) }, px: { value: H / 1080 * (HOCH ? .85 : 1.15) } }, vertexShader: `uniform float t,px; uniform vec3 O[3]; uniform vec2 X; attribute vec3 s; attribute float w; varying vec3 c;
    void main(){ int i = int(w+.5); vec3 o = i==0?O[0]:i==1?O[1]:O[2]; float t0 = ${T.strahl.toFixed(2)}+w*.12+s.x*.35, x = (position.x-X.x)/(X.y-X.x), t1 = mix(${T.wort.toFixed(2)},${T.wortE.toFixed(2)},x)-.10+s.y*.06; float l = clamp((t-t0)/(t1-t0),0.,1.), e = l*l*(3.-2.*l); e = e*e*(2.-e)*1.; e = clamp(e,0.,1.);
      vec3 d = normalize(o-vec3(0.,${(I0.p.y).toFixed(2)},0.)+.001)*(1.-exp(-3.*max(0.,t-t0)))*(1.5+s.z*3.); vec3 p = mix(o+d, position, e); float r = sin(l*3.1416);
      float a = s.y*6.283+l*7.+s.x*3.; p += r*vec3(cos(a)*(1.2+s.z*2.), sin(a*1.1)*(.7+s.x*1.3), sin(a+s.z*6.)*2.4);
      float nach = max(0.,t-t1-.12); p += nach*nach*vec3(s.x-.5,.8+s.y,s.z*3.)*3.; float k = (1.-smoothstep(0.,.45,nach))*smoothstep(0.,.08,t-t0);
      vec4 mv = viewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; gl_PointSize = k<=0. ? 0. : px*(1.1+s.z*1.8)*2.0*${DIST.toFixed(2)}/-mv.z; c = mix(vec3(.1,.85,.5), vec3(.9,1.5,1.2), step(.72,s.x))*k*(.55+.6*sin(t*30.*s.y+s.z*40.)*(1.-e)+e*.3); if (k<=0.) gl_Position = vec4(2.,2.,2.,1.); }`,
    fragmentShader: "varying vec3 c; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(c*smoothstep(1.,.2,d),1.); }" })); m.frustumCulled = false; scene.add(m); }

// little reward cards that fly up once at the end
const konf = 120, km = new THREE.InstancedMesh((() => { const s = new THREE.Shape(), a = .16, b = .11, r = .035; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5); return new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false, curveSegments: 5 }); })(), new THREE.MeshPhysicalMaterial({ roughness: .25, clearcoat: 1, side: 2 }), konf), kd = [];
for (let i = 0; i < konf; i++) { km.setColorAt(i, new THREE.Color([.208, .047, .92][i % 3], [.875, .612, .95][i % 3], [.537, .529, .93][i % 3]).convertSRGBToLinear()); const s = i % 2 ? 1 : -1; kd.push({ o: new V3(s * VIEW * .56, -VIEW * H / W * .3, rr(-6, -1.2)), v: new V3(-s * rr(2, 11), rr(11, 24) * (HOCH ? 1.25 : .85), rr(-1, 2)), r: new V3(rr(0, 6), rr(0, 6), rr(0, 6)), w: new V3(rr(-9, 9), rr(-9, 9), rr(-6, 6)), t: T.ende + rr(0, .22), k: rr(.7, 1.5) }); } km.frustumCulled = false; scene.add(km);

// air: slow smoke behind, soft dust in front
const rauch = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShaderMaterial({ depthWrite: false, uniforms: { ...FU, p: { value: 0 }, m: { value: new V3() } }, vertexShader: "varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }", fragmentShader: `varying vec2 q; uniform float t,p; uniform vec3 m;
  float h(vec2 a){ return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453); } float n(vec2 a){ vec2 i=floor(a),f=fract(a); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } float fb(vec2 a){ float s=0.,k=.5; for(int i=0;i<5;i++){ s+=k*n(a); a=a*2.03+vec2(3.1,1.7); k*=.5; } return s; }
  void main(){ vec2 a = q*.11; float f = fb(a+vec2(t*.10,-t*.06)+fb(a*1.7-t*.05)*1.4); float d = length((q-m.xy)*vec2(1.,1.05)); float g = exp(-d*d/150.); vec3 c = vec3(.0028,.0046,.0039) + vec3(.004,.030,.020)*f*f*(.3+g*1.3) + vec3(.010,.085,.052)*g*g*f*(.22+p*1.3); gl_FragColor = vec4(c,1.); }` })); rauch.position.z = -14; scene.add(rauch);
{ const P = [], s = []; for (let i = 0; i < 260; i++) { P.push(rr(-.9, .9) * VIEW, rr(-.9, .9) * VIEW * H / W * .8, rr(-9, 9)); s.push(rnd(), rnd()); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("s", new THREE.Float32BufferAttribute(s, 2));
  const m = new THREE.Points(g, addMat({ uniforms: { ...FU, px: { value: H / 1080 } }, vertexShader: `uniform float t,px; attribute vec2 s; varying float k; void main(){ vec3 p = position+vec3(sin(t*.4+s.x*20.)*.5, t*(.15+s.y*.25), cos(t*.3+s.y*30.)*.4); vec4 mv = viewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv; float u = abs(-mv.z-${DIST.toFixed(2)}); gl_PointSize = px*(2.5+u*1.5); k = .10/(1.+u*.9)*(.6+.4*sin(t*2.+s.x*30.)); }`, fragmentShader: "varying float k; void main(){ float d = length(gl_PointCoord-.5)*2.; gl_FragColor = vec4(vec3(.35,1.,.68)*k*smoothstep(1.,.75,d),1.); }" })); m.frustumCulled = false; scene.add(m); }

// lens: shock waves, colour fringes, light shafts, grain
const comp = new EffectComposer(R, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 })); comp.setPixelRatio(1); comp.setSize(W, H); comp.addPass(new RenderPass(scene, cam));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), .5, .7, .9); comp.addPass(bloom);
const linse = new ShaderPass({ uniforms: { tDiffuse: { value: null }, a: { value: W / H }, s: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, ca: { value: 0 }, gr: { value: new V3() }, bl: { value: 0 }, t: { value: 0 }, aus: { value: 1 } }, vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy,0.,1.); }", fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse; uniform float a,ca,bl,t,aus; uniform vec4 s[4]; uniform vec3 gr;
  vec3 T(vec2 p){ return texture2D(tDiffuse, clamp(p,.001,.999)).rgb; }
  void main(){ vec2 p = v; float ring = 0.; for (int i=0;i<4;i++) if (s[i].w>.002) { vec2 d = (v-s[i].xy)*vec2(a,1.); float l = length(d), x = (l-s[i].z)/.055; float k = exp(-x*x); p -= d/max(l,.001)/vec2(a,1.)*k*s[i].w*.045*x*1.4; ring += k*k*k*s[i].w; }
    vec2 c = v-.5; float q = ca*(.4+dot(c,c)*3.)+ring*.0035; vec3 f = vec3(T(p+c*q).r, T(p).g, T(p-c*q).b);
    if (gr.z>.01) { vec2 d = (gr.xy-v)/26.; float j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); vec2 u = v-d*.8*j; vec3 z = vec3(0.); float w = 1.; for (int i=0;i<26;i++) { u += d*.8; vec3 h = T(u); z += max(h-.55,0.)*w; w *= .93; } f += z/26.*gr.z*vec3(.6,1.25,.9); }
    f += vec3(.10,.55,.34)*ring*.55 + vec3(.75,1.,.88)*bl; f *= 1.-dot(c,c)*.75; f = max(f,0.); float mx = max(f.r,max(f.g,f.b)); if (mx>.8) { f *= (.8+.2*(1.-exp(-(mx-.8)/.6)))/mx; f = mix(f, vec3(1.), smoothstep(2.,14.,mx)*.75); } f *= aus;
    f = mix(1.055*pow(f,vec3(1./2.4))-.055, f*12.92, step(f,vec3(.0031308))); float n = fract(sin(dot(gl_FragCoord.xy+t*61.,vec2(12.9898,78.233)))*43758.5453)-.5; gl_FragColor = vec4(f+n*.018, 1.); }` }); linse.renderToScreen = true; comp.addPass(linse);

const stoss = [[T.karte, 1, 0], [T.innen, .9, 0], [T.aussen, .55, 0], [T.strahl, .9, 0], [T.k[0], .35, 1], [T.k[1], .45, 2], [T.k[2], .35, 3], [T.ende, 1, 4]], tmp = new V3(), Q = new THREE.Object3D();
const bild = p => { tmp.copy(p).project(cam); return [tmp.x * .5 + .5, tmp.y * .5 + .5]; };
window.draw = t => {
  FU.t.value = t;
  // camera: rushes in, shakes on every hit, comes to rest straight in front of the logo
  const ruhe = io(seg(t, 5.6, 8.4)), z = DIST * (mix(1.5, 1, out(seg(t, 0, 1.6))) - .05 * puls(t, T.karte, .25) + .16 * (io(seg(t, 2.3, 2.7)) - io(seg(t, 2.85, 3.15))) * -1 + .06 * seg(t, 3, 4) - .06 * io(seg(t, 4, 7.5))), win = mix(-.42, 0, out(seg(t, 0, 2))) + Math.sin(t * .9) * .10 * (1 - ruhe) * seg(t, 1.5, 3) ;
  let sh = 0; for (const [a, k] of stoss) sh += k * puls(t, a, .11); cam.position.set(Math.sin(win) * z, Math.sin(t * .7) * .5 * (1 - ruhe) + .6 * (1 - seg(t, 0, 2)), Math.cos(win) * z); cam.lookAt(0, 0, 0); cam.position.x += Math.sin(t * 91) * .10 * sh; cam.position.y += Math.sin(t * 77 + 1) * .13 * sh; cam.rotation.z += Math.sin(t * 63) * .009 * sh; cam.updateMatrixWorld();
  // dumbbell
  const zug = io(seg(t, 3.2, 4)), hub = -0.75 * io(seg(t, 2.42, 2.72)) * (1 - seg(t, 2.72, 2.72 + .28)) + (t > 2.72 ? .9 * Math.sin(Math.PI * seg(t, 2.86, 3.5)) * (1 - .3 * seg(t, 3, 3.5)) : 0); let klop = 0, neig = 0; for (const a of T.k) { klop += .22 * Math.sin(Math.PI * seg(t, a - .16, a + .2)); neig += .10 * Math.sin(Math.PI * seg(t, a - .16, a + .2)); }
  icon.position.lerpVectors(I0.p, I1.p, zug); icon.position.y += hub + klop * (HOCH ? 1 : .55); icon.position.z = 1.6 * Math.sin(Math.PI * zug); const sc = mix(I0.s, I1.s, zug) * (1 + .05 * puls(t, T.ende, .18)); icon.scale.set(sc * (1 - .07 * puls(t, T.innen, .07)), sc * (1 + .05 * puls(t, T.innen, .07)), sc);
  icon.rotation.set(.35 * Math.sin(Math.PI * seg(t, 2.42, 3)) - neig, Math.sin(Math.PI * 2 * zug) * .35 + (zug >= 1 ? 0 : 0), -.12 * Math.sin(Math.PI * zug));
  karte.visible = t >= T.karte - .02; { const x = seg(t, T.karte, T.karte + .5), b = t < T.karte ? .9 : 1 + .28 * Math.sin(Math.PI * seg(t, T.karte, T.karte + .4)) * (1 - x * .4); karte.position.copy(karte.userData.p); karte.position.z = .9 * Math.sin(Math.PI * x); karte.rotation.set(0, Math.PI * 2 * out(x), 0); karte.scale.setScalar(b); }
  platten.forEach((m, i) => { const innen = i === 1 || i === 2, s = i < 2 ? -1 : 1, t1 = innen ? T.innen : T.aussen, x = seg(t, t1 - .42, t1), e = x ** 2.2, r = puls(t, t1, .06) * (t > t1 ? Math.sin((t - t1) * 55) : 0) * .05; m.visible = x > 0; m.position.copy(m.userData.p); m.position.x += s * (9 * (1 - e) + r); m.position.z += 3 * (1 - e); m.rotation.set((1 - e) * 9 * s, (1 - e) * 1.1 * s, 0); });
  strahl.forEach((m, i) => { const x = seg(t, T.strahl + i * .12, T.strahl + i * .12 + .32), b = x <= 0 ? 0 : back(x) * (1 + .22 * T.k.reduce((k, a) => k + puls(t, a, .12), 0) + .3 * puls(t, T.ende, .15)); m.visible = b > 0; m.position.copy(m.userData.p); m.scale.set(Math.min(1.25, b), b, Math.min(1.2, b)); });
  // word, line, lights
  wort.scale.setScalar(WS); if (!HOCH) { icon.scale.z *= mix(1, .3, ruhe); wort.scale.z = mix(1, .5, ruhe); } U.uWipe.value = wipe(t); wort.children.forEach(m => { if (m.isMesh) m.visible = t > T.wort - .05; });
  klein.forEach((k, i) => { const x = seg(t, T.k[i] - .2, T.k[i]); k.visible = x > 0; k.position.copy(k.userData.p); k.position.z = 7 * (1 - x ** 2.4); k.scale.setScalar(1 + .10 * puls(t, T.k[i], .09)); k.rotation.x = (1 - x) * -.9; });
  U.uSweep.value = t > T.ende - .1 ? mix(-9, 11, seg(t, T.ende - .1, T.ende + 1)) + (t > 7.7 ? -99 : 0) : t > 2.3 && t < 2.9 ? mix(-6, 6, seg(t, 2.3, 2.9)) : -99; U.uHeat.value = 1.5 * puls(t, T.karte, .16) + .22 * puls(t, T.innen, .12) + .16 * puls(t, T.aussen, .12) + .35 * puls(t, T.strahl, .2) + .25 * puls(t, T.ende, .25);
  for (const f of faeden) { const b = f.kopf(t); f.u.b.value = b; f.u.a.value = f.i ? b - .30 : t < 1 ? b - .26 : mix(b - .26, f.sp, seg(t, 1, 1.4)); f.u.k.value = t > T.karte ? puls(t, T.karte, .07) : f.i ? 1 - seg(t, 1.05, 1.3) : 1 + seg(t, 1.3, 1.5) * 1.5; f.m.visible = f.u.k.value > .01; }
  glow.position.copy(t < T.karte ? faeden[0].c.getPointAt(cl(faeden[0].kopf(t))) : icon.position).add(tmp.set(0, 0, 1.6)); glow.intensity = t < T.karte ? 18 : 30 * (puls(t, T.karte, .2) + puls(t, T.strahl, .3));
  kd.forEach((k, i) => { const s = Math.max(0, t - k.t), d = (1 - Math.exp(-1.5 * s)) / 1.5; Q.position.copy(k.o).addScaledVector(k.v, d); Q.position.y -= 4.6 * s * s * .85; Q.position.x += Math.sin(s * 4 + i) * .2; Q.rotation.set(k.r.x + k.w.x * s, k.r.y + k.w.y * s, k.r.z + k.w.z * s); Q.scale.setScalar(s > 0 ? k.k : 0); Q.updateMatrix(); km.setMatrixAt(i, Q.matrix); }); km.instanceMatrix.needsUpdate = true; km.visible = t > T.ende && t < 9;
  let en = 0; for (const [a, k] of stoss) en += k * puls(t, a, .3); rauch.material.uniforms.p.value = en; rauch.material.uniforms.m.value.copy(icon.position).multiplyScalar(1.4 * (1 - zug));
  bloom.strength = .13 + .30 * Math.min(1.1, en) + (t < 1.6 ? .45 : 0) + .35 * seg(t, 3, 3.3) * (1 - seg(t, 4.7, 5));
  // lens
  scene.updateMatrixWorld(); const akt = stoss.filter(([a]) => t >= a && t < a + .9).slice(-4), L = linse.uniforms; L.s.value.forEach((v, i) => { const x = akt[i]; if (!x) return v.set(0, 0, 0, 0); const ort = x[2] === 0 ? icon.position : x[2] === 4 ? tmp.set(0, 0, 0).clone() : klein[x[2] - 1].userData.p.clone().add(WP), s = t - x[0]; v.set(...bild(ort), out(cl(s / .9)) * (x[1] > .5 ? 1.25 : .5), x[1] * (1 - s / .9) ** 1.6); });
  L.ca.value = .002 * (1 - ruhe) + .016 * Math.min(1, sh); L.bl.value = .30 * puls(t, T.karte, .06) + .08 * puls(t, T.strahl, .06) + .07 * puls(t, T.ende, .08); L.gr.value.set(...bild(icon.position), t < 1.45 ? .35 : 1.15 * Math.min(1, puls(t, T.karte, .35) + puls(t, T.strahl, .5) + .45 * puls(t, T.ende, .4))); L.t.value = t % 1; L.aus.value = seg(t, 0, .12);
  comp.render();
};
window.info = { teile: teile.length, platten: platten.length, buch: buch.length, klein: klein.map(k => k.children.length) }; window.bereit = true;
