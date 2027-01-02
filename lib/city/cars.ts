import * as THREE from "three";
import type { Loop } from "./lanes";
import { patch, swap } from "./materials";
import type { Shape } from "./pack";
import { flatShadow, type Patches } from "./shade";
import { SUN, type Spot, type World } from "./world";
/** All invented: colours, places and ways of the cars. Windows, doors and lamps are painted by the shader onto one soft shape. */
export const PAINT = [0x5c6064, 0x15191d, 0x9c9a94, 0x1b3b58, 0x6e1d18, 0x33463a, 0xb5b1a6];
const AXLE = 1.27;

function carShape(car: Shape) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(car.position, v => v / 1e4), 3)); g.setAttribute("normal", new THREE.BufferAttribute(car.normal, 3, true)); g.setIndex(new THREE.BufferAttribute(car.index, 1)); return g; }
/** `drive`: 0 parked with the lamps off, 1 driving. The instance colour is the paint. */
function carPaint() {
  return patch(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .06 }), "car", {}, shader => {
    shader.vertexShader = swap(shader.vertexShader, [["#include <common>", "#include <common>\nattribute vec4 drive; varying vec3 vP, vN; varying vec4 vDrive;"], ["#include <begin_vertex>", "#include <begin_vertex>\nvP = position; vN = normal; vDrive = drive;"]]);
    shader.fragmentShader = swap(shader.fragmentShader, [
      ["#include <common>", /* glsl */`#include <common>
varying vec3 vP, vN; varying vec4 vDrive; float cRough, cMetal, cCoat; vec3 cGlow;
float in2(float d) { return clamp(.5 - d / max(fwidth(d), 1e-4), 0., 1.); }
float box(vec2 p, vec2 c, vec2 h, float r) { vec2 q = abs(p - c) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float line(float d, float w) { float f = fwidth(d) + 1e-4; return clamp((w + f - abs(d)) / f, 0., 1.) * min(1., w * 2. / f); }
float half2(vec2 p, vec2 a, vec2 b) { vec2 e = normalize(b - a); return dot(p - a, vec2(e.y, -e.x)); }
vec3 paintCar(vec3 paint) {
  vec3 p = vP, n = normalize(vN); float z = abs(p.z); vec3 c = paint; cRough = .42; cMetal = .35; cCoat = 1.; cGlow = vec3(0.);
  float glass = 0.; bool flank = z > .725 - .33 * (p.y - .93) - .07 * (p.x + .4) * (p.x + .4) / 1.7;
  if (flank && p.y > .97) { // side windows between the pillars
    vec2 q = p.xy; float d = max(max(half2(q, vec2(1.03, .98), vec2(.36, 1.345)), q.y - 1.385), max(1.0 - q.y, half2(q, vec2(-1.30, 1.36), vec2(-1.66, 1.0))));
    glass = in2(d) * (1. - in2(abs(q.x + .27) - .035)); c = mix(c, vec3(.012), in2(d - .018)); cMetal *= 1. - in2(d - .018);
  } else if (p.y > .93 && p.x > .1) glass = in2(max(max(.975 - p.y, p.y - 1.375), z - (.735 - .36 * (p.y - .95)))); // windscreen
  else if (p.y > .95 && p.x < -1.3) glass = in2(max(max(1.06 - p.y, p.y - 1.36), z - (.66 - .30 * (p.y - .95))));
  float hub = min(length(p.xy - vec2(${AXLE}, .32)), length(p.xy - vec2(-${AXLE}, .32)));
  if (abs(n.z) > .4 && p.y < 1. && hub > .34) { // doors, handles, sill
    float in1 = step(.33, p.y) * step(p.y, .985); float gap = max(max(line(p.x - .86 + .35 * max(0., .55 - p.y), .004), line(p.x + .27, .004)), line(p.x + 1.08 - .5 * max(0., .62 - p.y) , .004)) * in1; gap = max(gap, line(p.y - .33, .004) * step(-1.0, p.x) * step(p.x, .8)); c *= 1. - .85 * gap;
    float grip = min(box(p.xy, vec2(-.12, .86), vec2(.085, .014), .012), box(p.xy, vec2(-.92, .87), vec2(.085, .014), .012)); c = mix(c, c * .4 + .02, in2(grip)); c *= 1. - .5 * line(grip - .006, .004);
  }
  float sill = in2(p.y - .30); c = mix(c, vec3(.018), sill); cCoat *= 1. - sill; cRough = mix(cRough, .7, sill); cMetal *= 1. - sill;
  if (n.x > .25 && p.x > 1.5) { // front
    float grille = in2(box(vec2(p.z, p.y), vec2(0., .43), vec2(.56, .085), .05)), lamp = in2(box(vec2(z, p.y + (z - .6) * .12), vec2(.635, .675), vec2(.165, .062), .04)), plate = in2(box(vec2(p.z, p.y), vec2(0., .44), vec2(.26, .056), .01));
    c = mix(c, vec3(.012), grille); c = mix(c, vec3(.55), plate); c = mix(c, vec3(.10, .11, .12), lamp); cRough = mix(cRough, .12, lamp); cMetal *= 1. - max(max(grille, lamp), plate);
    float bulb = smoothstep(.075, .02, length(vec2(z - .64, p.y - .68))); cGlow += lamp * vDrive.x * (vec3(1.3, 1.15, .9) * .8 + vec3(9., 8., 6.4) * bulb);
  }
  if (n.x < -.25 && p.x < -1.5) { // back
    float lamp = in2(box(vec2(z, p.y), vec2(.665, .80), vec2(.13, .085), .04)), plate = in2(box(vec2(p.z, p.y), vec2(0., .70), vec2(.26, .056), .01)), gap = line(box(vec2(p.z, p.y), vec2(0., .78), vec2(.52, .24), .05), .004);
    c *= 1. - .8 * gap; c = mix(c, vec3(.5), plate); c = mix(c, vec3(.16, .008, .006), lamp); cMetal *= 1. - max(lamp, plate); cGlow += lamp * vec3(1., .035, .015) * (.05 + vDrive.x * .9 + vDrive.y * 3.4);
  }
  c = mix(c, vec3(.010, .012, .014), glass); cRough = mix(cRough, .05, glass); cMetal *= 1. - glass;
  if (hub < .345) { // tyre and rim, or the dark inside of the arch
    float rim = in2(hub - .212); vec2 q = p.x > 0. ? p.xy - vec2(${AXLE}, .32) : p.xy - vec2(-${AXLE}, .32); float a = atan(q.y, q.x) + vDrive.z, spoke = smoothstep(.32, .40, abs(fract(a * 5. / 6.2832) - .5) + hub * .3); vec3 metal = mix(vec3(.02), vec3(.42), max(spoke, max(smoothstep(.185, .195, hub), smoothstep(.055, .045, hub))));
    float shown = step(.62, z); c = mix(vec3(.014), metal, rim) * shown; cRough = mix(.88, .35, rim); cMetal = rim * .8; cCoat = 0.; cGlow = vec3(0.);
  }
  return c;
}`],
      ["#include <color_fragment>", "diffuseColor.rgb = paintCar(vColor.rgb);"],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = cRough;"], ["#include <metalnessmap_fragment>", "float metalnessFactor = cMetal;"],
      ["#include <emissivemap_fragment>", "totalEmissiveRadiance = cGlow;"], ["#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= cCoat;"],
    ]);
  });
}

type Car = { loop: Loop; at: number; speed: number; colour: number; brake: number; turn: number; sun: number; rise: number; x: number; z: number };
export type Parked = Spot & { turn: number; colour: number };
/** What a driver has to watch out for besides the other cars. */
export type Hindrance = Spot & { r: number };
/** Many cars of one shape in one go, filled anew for every picture. */
class Batch {
  readonly mesh: THREE.InstancedMesh; n = 0; private readonly drive: THREE.InstancedBufferAttribute; private readonly tone = new THREE.Color();
  constructor(shape: THREE.BufferGeometry, paint: THREE.Material, most: number) { this.drive = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); shape.setAttribute("drive", this.drive); this.mesh = new THREE.InstancedMesh(shape, paint, most); this.mesh.setColorAt(0, this.tone); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; }
  add(at: THREE.Matrix4, colour: number, on: number, brake: number, turn: number) { this.mesh.setMatrixAt(this.n, at); this.mesh.setColorAt(this.n, this.tone.set(colour)); this.drive.setXYZW(this.n++, on, brake, turn, 0); }
  done() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = this.drive.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
/** Parked cars that never move, and a few that drive around their blocks and brake for whoever is in the way. */
export class Cars {
  readonly group = new THREE.Group(); private readonly paint = carPaint(); private readonly dark = flatShadow({ key: "car" }); private readonly close: Batch; private readonly distant: Batch; private readonly shadow: THREE.InstancedMesh; private readonly lit: THREE.InstancedBufferAttribute; private first = true;
  readonly cars: Car[] = []; private readonly dummy = new THREE.Object3D(); private tick = 0;
  /** Three circles per car, for bumping into it. */
  readonly bodies: Hindrance[] = [];
  /** So many of the cars are on the road; the others wait out of sight. */
  busy = Infinity;
  constructor(private readonly world: World, shapes: Shape[], private readonly parked: Parked[], fleet: { loop: Loop; at: number }[]) {
    const most = parked.length + fleet.length, far = carShape(shapes[1]), low = far.clone(); fleet.forEach(({ loop, at }, i) => { this.cars.push({ loop, at, speed: loop.limit(at) * .8, colour: PAINT[(i * 3 + 2) % PAINT.length], brake: 0, turn: 0, sun: 1, rise: 0, x: 0, z: 0 }); for (let k = 0; k < 3; k++) this.bodies.push({ x: 0, z: 0, r: 1 }); });
    this.close = new Batch(carShape(shapes[0]), this.paint, most); this.distant = new Batch(far, this.paint, most); this.distant.mesh.castShadow = true;
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(fleet.length * 2), 2); low.setAttribute("lit", this.lit); this.shadow = new THREE.InstancedMesh(low, this.dark, fleet.length); this.shadow.renderOrder = 2; this.shadow.frustumCulled = false; this.shadow.count = 0; this.group.add(this.close.mesh, this.distant.mesh, this.shadow); this.place(0, { x: 0, z: 0 }, { x: 0, z: 0 });
  }
  /** Free metres ahead of a car: until the next car on the same way, or somebody standing or riding in the lane. */
  gap(car: Car, others: readonly Hindrance[]) {
    let free = 60;
    for (const [i, o] of this.cars.entries()) if (o !== car && i < this.busy && o.loop === car.loop) { const d = ((o.at - car.at) % car.loop.length + car.loop.length) % car.loop.length - 5.2; free = Math.min(free, d); }
    const p = car.loop.at(car.at); for (const o of others) { if (Math.abs(o.x - p.x) + Math.abs(o.z - p.z) > 34) continue; for (let a = 1.6; a < 20 && a - 2.6 < free; a += .8) { const q = car.loop.at(car.at + a); if (Math.hypot(q.x - o.x, q.z - o.z) < o.r + 1.02) { free = a - 2.6; break; } } }
    return free;
  }
  update(dt: number, others: readonly Hindrance[], eye: Spot, look: Spot, patches: Patches) {
    for (const [i, car] of this.cars.entries()) {
      if (i >= this.busy) continue;
      const free = this.gap(car, others), safe = free < 1.2 ? 0 : Math.sqrt(2 * 2.6 * (free - 1.2)), wanted = Math.min(car.loop.limit(car.at), safe), change = wanted - car.speed;
      car.brake += ((change < -.25 || car.speed < .2 ? 1 : 0) - car.brake) * (1 - Math.exp(-dt * 12)); car.speed = Math.max(0, car.speed + Math.max(-7 * dt, Math.min(1.9 * dt, change))); car.at += car.speed * dt; car.turn = (car.turn - car.speed * dt / .32) % 62.8318;
    }
    this.place(dt, eye, look, patches);
  }
  /** The sun's shadow of the parked cars is drawn once, before the first step; until then all of them are in one batch. */
  private place(dt: number, eye: Spot, look: Spot, patches?: Patches) {
    this.tick++; const d = this.dummy, { world, close, distant } = this; if (dt) this.first = false; close.n = distant.n = 0; let shades = 0;
    const batch = (x: number, z: number) => { const dx = x - eye.x, dz = z - eye.z; if (this.first) return distant; return dx * look.x + dz * look.z < -14 ? null : Math.hypot(dx, dz) < 30 ? close : distant; };
    this.parked.forEach((p, i) => { const b = batch(p.x, p.z); if (!b) return; d.position.set(p.x, world.height(p.x, p.z), p.z); d.rotation.set(0, p.turn, 0); d.updateMatrix(); b.add(d.matrix, p.colour, 0, 0, i * 1.7 % 6); });
    this.cars.forEach((car, i) => {
      if (i >= this.busy) { for (let k = 0; k < 3; k++) this.bodies[i * 3 + k].x = 1e6; return; }
      const a = car.loop.at(car.at - AXLE), b = car.loop.at(car.at + AXLE), x = car.x = (a.x + b.x) / 2, z = car.z = (a.z + b.z) / 2, ya = world.height(a.x, a.z), yb = world.height(b.x, b.z), y = (ya + yb) / 2, turn = Math.atan2(-(b.z - a.z), b.x - a.x);
      for (let k = 0; k < 3; k++) { const body = this.bodies[i * 3 + k], t = (k - 1) * 1.25; body.x = x + Math.cos(turn) * t; body.z = z - Math.sin(turn) * t; }
      if (!dt || (this.tick + i) % 6 === 0) { car.rise = (world.height(x - SUN[0] * 8, z - SUN[2] * 8) - y) / 8; const s = world.sunny(x, y + 1, z) ? 1 : 0; car.sun = dt ? car.sun + (s - car.sun) * Math.min(1, dt * 24) : s; }
      if (this.first) return; const into = batch(x, z); if (!into) return; d.position.set(x, y, z); d.rotation.set(0, turn, Math.atan2(yb - ya, 2 * AXLE), "YXZ"); d.updateMatrix(); into.add(d.matrix, car.colour, 1, car.brake, car.turn); patches?.add(x, y, z, turn, 2.3, 1.12);
      if (car.sun > .02 && Math.hypot(x - eye.x, z - eye.z) < 90) { this.shadow.setMatrixAt(shades, d.matrix); this.lit.setXY(shades++, car.sun, car.rise); }
    });
    close.done(); distant.done(); this.shadow.count = shades; this.shadow.instanceMatrix.needsUpdate = this.lit.needsUpdate = true;
  }
  dispose() { this.close.dispose(); this.distant.dispose(); [this.shadow.geometry, this.shadow, this.paint, this.dark].forEach(t => t.dispose()); }
}
