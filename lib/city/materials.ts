import * as THREE from "three";
import { FRONTS, ROOMS, WINDOWS, type drawFacades } from "./facades";
import { SUN } from "./world";
type Facades = ReturnType<typeof drawFacades>;
const vec = (v: readonly number[]) => `vec3(${v.map(n => n.toFixed(5)).join(",")})`;
/** The evening sky. Used for the dome, for reflections and for the haze, so everything fits together. */
export const SKY = /* glsl */`
const vec3 SUN = ${vec(SUN)};
vec3 sky(vec3 d) {
  float s = max(dot(d, SUN), 0.), y = max(d.y, 0.);
  vec3 c = mix(vec3(1.25, .72, .36), vec3(.42, .52, .66), smoothstep(0., .42, y));
  c = mix(c, vec3(.20, .34, .58), smoothstep(.3, 1., y));
  c += vec3(1.6, .85, .35) * pow(s, 7.) * .55 + vec3(3., 1.9, .9) * pow(s, 60.) + vec3(26., 18., 10.) * smoothstep(.9994, .9998, s);
  return mix(c, vec3(.30, .24, .21), smoothstep(0., -.08, d.y));
}`;
export const patch = <M extends THREE.Material>(material: M, key: string, uniforms: Record<string, THREE.IUniform>, change: (s: { vertexShader: string; fragmentShader: string }) => void) => { material.customProgramCacheKey = () => key; material.onBeforeCompile = shader => { Object.assign(shader.uniforms, uniforms); change(shader); }; return material; };
export const swap = (text: string, pairs: [string, string][]) => pairs.reduce((all, [from, to]) => { if (!all.includes(from)) throw new Error(`shader ${from}`); return all.replace(from, to); }, text);

export const skyMaterial = () => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  vertexShader: "varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }",
  fragmentShader: `${SKY} varying vec3 d; void main() { gl_FragColor = vec4(min(sky(normalize(d)), vec3(24.)), 1.); }`,
});

/** Houses: plaster, base, windows and shop fronts from the modules; behind the glass of a shop lies a real room. */
export function houseMaterial(facades: Facades, noise: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .9 });
  return patch(material, "houses", { fc: { value: facades.colour }, fm: { value: facades.matter }, fr: { value: facades.rooms }, nz: { value: noise } }, shader => {
    shader.vertexShader = swap(shader.vertexShader, [
      ["#include <common>", "#include <common>\nattribute vec4 face; attribute vec4 wall; varying vec4 vWall; varying vec3 vAt, vFace; flat varying vec2 vKind;"],
      ["#include <beginnormal_vertex>", "vec3 objectNormal = normalize(face.xyz * 2. - step(.5, face.xyz) * 2.007843);"],
      ["#include <begin_vertex>", "vec3 transformed = position; vWall = wall * 655.35 - vec4(0., 0., 50., 0.); vAt = (modelMatrix * vec4(transformed, 1.)).xyz; vFace = objectNormal; float w8 = floor(face.w * 255. + .5); vKind = vec2(step(127.5, w8), mod(w8, 128.) / 127.);"],
    ]);
    shader.fragmentShader = swap(shader.fragmentShader, [
      ["#include <common>", /* glsl */`#include <common>
precision highp sampler2DArray;
uniform sampler2DArray fc, fm, fr; uniform sampler2D nz;
varying vec4 vWall; varying vec3 vAt, vFace; flat varying vec2 vKind;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 oCol, oGlow, oNor; float oRough;
void facade() {
  float s = vKind.y; oGlow = vec3(0.); oRough = .92; oNor = normalize(vFace); vec3 V = normalize(cameraPosition - vAt); if (dot(oNor, V) < 0.) oNor = -oNor;
  vec4 far = texture2D(nz, vAt.xz * .021 + vAt.y * .013);
  if (vKind.x < .5) { // roof
    bool clay = fract(s * 13.) < .62; vec3 c = clay ? vec3(.33, .145, .085) : vec3(.16, .16, .17); float rows = fract(vAt.y * 3.2 + far.g * .2), soft = clamp(1. - fwidth(vAt.y * 3.2) * 1.6, 0., 1.);
    oCol = c * (.55 + .8 * far.r) * (clay ? mix(1., .72 + .4 * smoothstep(0., .35, rows), soft) : 1.); oRough = clay ? .85 : .55; return;
  }
  float u = vWall.x, w = vWall.y, v = vWall.z, h = vWall.w;
  float pick = floor(s * 6.99); vec3 base = pick < 1. ? vec3(.60, .52, .39) : pick < 2. ? vec3(.56, .41, .26) : pick < 3. ? vec3(.53, .50, .45) : pick < 4. ? vec3(.64, .60, .52) : pick < 5. ? vec3(.44, .42, .40) : pick < 6. ? vec3(.54, .35, .26) : vec3(.48, .50, .41);
  vec4 near = texture2D(nz, vec2(u, v) * .23 + s);
  base *= (.62 + .62 * far.r) * (.86 + .26 * near.r) * (.93 + .14 * near.g) * (.72 + .28 * smoothstep(0., 2.6, v)); oCol = base;
  if (w < 1.7 || h < 4.) return;
  float gf = 4.1, nf = max(1., floor((h - gf - .7) / 3.15)), fh = (h - gf - .7) / nf; vec2 du = vec2(dFdx(u), dFdy(u)), dv = vec2(dFdx(v), dFdy(v));
  float edge = fwidth(v) + .01; oCol = mix(oCol, base * 1.25, smoothstep(h - .55 - edge, h - .55 + edge, v)); oCol *= 1. - .5 * smoothstep(.24, 0., abs(v - h + .72));
  oCol = mix(oCol, base * 1.28, smoothstep(edge + .11, .11, abs(v - gf - .02))); oCol *= 1. - .35 * smoothstep(.16, 0., abs(v - gf + .22));
  float layer, cells, size; vec2 p, dx, dy; bool front = v < gf;
  if (front) { cells = max(1., floor(w / 4.4)); size = w / cells; p = vec2(u / size, v / gf); dx = vec2(du.x / size, dv.x / gf); dy = vec2(du.y / size, dv.y / gf); }
  else { if (v > h - .7) return; cells = max(1., floor(w / 2.75)); size = w / cells; p = vec2(u / size, (v - gf) / fh); dx = vec2(du.x / size, dv.x / fh); dy = vec2(du.y / size, dv.y / fh); }
  vec2 id = floor(p), q = p - id; if (id.x < 0. || id.x >= cells || id.y < 0.) return; float r = hash(id + floor(s * 127. + .5) * 3.7);
  if (front) { float quiet = step(.74, fract(s * 5.1)); layer = ${WINDOWS}. + (quiet > .5 || w < 3.4 ? 5. : floor(r * ${FRONTS - .01})); } else layer = floor(fract(s * 7.3) * ${WINDOWS - .01});
  vec4 c = textureGrad(fc, vec3(q, layer), dx, dy), m = textureGrad(fm, vec3(q, layer), dx, dy);
  oCol = oCol * (1. - c.a) + c.rgb; vec3 t = normalize(vec3(vFace.z, 0., -vFace.x)); oNor = normalize(oNor + (t * (m.b - .502) + vec3(0., m.a - .502, 0.)) * 1.7);
  float glass = m.r; oRough = mix(.88, .07, glass);
  if (!front) { float on = step(.80, r) * (.55 + .8 * fract(r * 17.)); oGlow = vec3(1., .56, .24) * on * m.g * .85; return; }
  if (glass > .02) {
    float ri = fract(r * 7.7), type = floor(ri * ${ROOMS - .01}); vec3 look = normalize(vAt - cameraPosition), n = normalize(vFace); if (dot(n, look) > 0.) n = -n;
    vec3 way = vec3(dot(look, t), look.y, max(-dot(look, n), .02)), at = vec3(q.x * size, v, 0.), lo = vec3(.0, .22, 0.), hi = vec3(size, 3.45, 3.4);
    vec3 far3 = (mix(lo, hi, step(0., way)) - at) / way; far3 = max(far3, 0.); float k = min(min(far3.x, far3.y), far3.z); vec3 hit = at + way * k; vec3 inside; vec2 at2 = vec2(hit.x / size, (hit.y - .22) / 3.23);
    float blur = max(length(dx), length(dy)) * 1.4; vec3 back = textureGrad(fr, vec3(at2, type), vec2(blur, 0.), vec2(0., blur)).rgb, tone = textureLod(fr, vec3(.5, .5, type), 7.).rgb;
    if (k == far3.z) inside = back; else if (k == far3.y) { if (way.y > 0.) { vec2 lamp = abs(fract(vec2(hit.x / size * 2., hit.z / 1.7)) - .5); inside = tone * .8 + vec3(2.6, 2.1, 1.4) * smoothstep(.2, .14, max(lamp.x * .7, lamp.y * 1.6)) * step(type, 4.5); } else inside = tone * vec3(.42, .33, .26) * (1. + .5 * hit.z / 3.4); }
    else inside = textureGrad(fr, vec3(hit.z / 4.4, at2.y, type), vec2(blur * 3., 0.), vec2(0., blur)).rgb * (.45 + .25 * hit.z / 3.4);
    oGlow = inside * glass * (.30 + .30 * r) * (.75 + .25 * smoothstep(.2, 2.8, v));
  }
}`],
      ["#include <map_fragment>", "facade(); diffuseColor.rgb = oCol;"],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = oRough;"],
      ["#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(oNor, 0.)).xyz);"],
      ["#include <emissivemap_fragment>", "totalEmissiveRadiance = oGlow;"],
    ]);
  });
}

/** Road, kerb, pavement and grass. How wet a spot is goes into the alpha channel; the last pass turns it into a mirror. */
export function groundMaterial(area: THREE.Texture, noise: THREE.Texture, size: number) {
  return patch(new THREE.MeshStandardMaterial(), "ground", { ar: { value: area }, nz: { value: noise } }, shader => {
    shader.vertexShader = swap(shader.vertexShader, [["#include <common>", "#include <common>\nvarying vec3 vAt;"], ["#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;"]]);
    shader.fragmentShader = swap(shader.fragmentShader, [
      ["#include <common>", /* glsl */`#include <common>
uniform sampler2D ar, nz; varying vec3 vAt; vec3 gCol; float gRough, gWet, gShade;
float cell(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void ground() {
  vec4 a = texture2D(ar, vAt.xz / ${size.toFixed(1)} + .5); float k = (a.r * 255. - 128.) / 20., away = a.g * 15.94, e = fwidth(k) * .7 + .004; vec2 p = mat2(.735, -.678, .678, .735) * vAt.xz;
  vec4 big = texture2D(nz, p * .037), mid = texture2D(nz, p * .19), fine = texture2D(nz, p * 1.3); float road = smoothstep(-e, e, k);
  // pavement: big slabs, fine joints, old chewing gum
  vec2 g = p / (a.a > .5 ? vec2(1.6, 1.6) : vec2(1.25, .85)), f = abs(fract(g) - .5), w = fwidth(g); float joint = max(smoothstep(.5 - .011 - w.x, .5 - .004, f.x) * clamp(.06 / w.x, 0., 1.), smoothstep(.5 - .014 - w.y, .5 - .005, f.y) * clamp(.06 / w.y, 0., 1.)), tint = mix(.5, cell(floor(g)), clamp(.35 / max(w.x, w.y), 0., 1.));
  vec3 slab = vec3(.30, .285, .262) * (.70 + .24 * tint + .30 * big.r + .22 * (fine.g - .5)) * (1. - .55 * joint); slab *= 1. - .42 * smoothstep(.90, .95, texture2D(nz, p * .53 + .37).b) * (1. - road); slab *= 1. - .25 * mid.a;
  // road: asphalt with patches, cracks and tyre marks
  vec3 tar = vec3(.086, .083, .084) * (.62 + .55 * big.r + .55 * (fine.g - .5)); tar *= 1. - .55 * texture2D(nz, p * .067 + .2).a; tar *= 1. - .26 * step(.60, texture2D(nz, floor(p * vec2(.16, .42)) * .173).b) * step(.1, k);
  gCol = mix(slab, tar, road); float stone = smoothstep(-.17 - e, -.17 + e, k) * (1. - smoothstep(-e, e, k)); gCol = mix(gCol, vec3(.40, .385, .355) * (.75 + .35 * fine.g) * (1. - .5 * smoothstep(.49, .5, abs(fract(dot(p, vec2(.7, .7))) - .5))), stone);
  gCol *= 1. - .45 * smoothstep(.16, 0., abs(k - .05)) * road; // dirt in the gutter
  float pool = big.r + (mid.r - .5) * .35 + .16 * smoothstep(1.6, 0., k); gWet = road * max(smoothstep(.55, .68, pool), .16); gCol *= 1. - .42 * gWet; gRough = mix(.90, .30, gWet);
  vec3 lawn = vec3(.085, .115, .038) * (.6 + .7 * fine.g + .3 * mid.r); float green = smoothstep(.35, .65, a.b); gCol = mix(gCol, lawn, green); gWet *= 1. - green; gRough = mix(gRough, .95, green);
  gShade = .45 + .55 * smoothstep(0., 2.4, away);
}`],
      ["#include <map_fragment>", "ground(); diffuseColor.rgb = gCol * gShade;"],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = gRough;"],
      ["#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = 1. - gWet * .9;"],
    ]);
  });
}
export const RIPPLE = /* glsl */`
vec3 ripple(vec2 p, float strength) { vec4 n = texture2D(nz, p * .35), m = texture2D(nz, p * 1.7 + .3); return normalize(vec3((n.r - .5) * .05 + (m.g - .5) * .025 * strength, 1., (n.b - .5) * .035 + (m.r - .5) * .025 * strength)); }`;
