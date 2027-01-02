import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { angle } from "./lanes";
import { patch, swap } from "./materials";
import type { Seat } from "./rig";
import { flatShadow, type Cast, type Patches } from "./shade";
import type { Spot, World } from "./world";
/** Measures of the bicycle in metres, z to the front: wheels, crank, steering axis. */
const WHEEL = .345, REAR = -.50, FRONT = .60, CRANK = { y: .295, z: -.06, arm: .17 }, HEAD = { y: .70, z: .425 }, TILT = .30, GEAR = 4.6;
const GREEN = 0x35df89, BLACK = 0x15181a, METAL = 0x8d9298, LEATHER = 0x5a3520;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const tint = (g: THREE.BufferGeometry, colour: number) => { const c = new THREE.Color(colour), n = g.attributes.position.count; g.deleteAttribute("uv"); g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); return g; };
const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, colour: number, sides = 8) => { const way = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, way.length(), sides); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), way.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return tint(g, colour); };
const box = (w: number, h: number, d: number, at: THREE.Vector3, colour: number) => tint(new THREE.BoxGeometry(w, h, d).translate(at.x, at.y, at.z), colour);
const bent = (points: THREE.Vector3[], r: number, colour: number) => tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 5, r, 7), colour);
/** The guard over a wheel, a thin arch. */
const guard = (z: number, from: number, to: number) => bent(Array.from({ length: 9 }, (_, i) => { const a = from + (to - from) * i / 8; return v(0, WHEEL + Math.sin(a) * .372, z + Math.cos(a) * .372); }), .017, BLACK).applyMatrix4(new THREE.Matrix4().makeScale(1.5, 1, 1));

function wheelShape() { const parts = [tint(new THREE.TorusGeometry(WHEEL - .018, .019, 8, 36).rotateY(Math.PI / 2), BLACK), tint(new THREE.TorusGeometry(WHEEL - .042, .010, 6, 36).rotateY(Math.PI / 2), METAL), tint(new THREE.CylinderGeometry(.022, .022, .09, 10).rotateZ(Math.PI / 2), METAL)]; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, s = i % 2 ? .03 : -.03; parts.push(tube(v(s, Math.sin(a + .35) * .02, Math.cos(a + .35) * .02), v(0, Math.sin(a) * (WHEEL - .045), Math.cos(a) * (WHEEL - .045)), .0016, METAL, 3)); } return mergeGeometries(parts); }
function frameShape() {
  const seat = v(0, .76, -.235), low = v(0, CRANK.y, CRANK.z), top = v(0, .82, .385), head = v(0, HEAD.y + .02, HEAD.z - .005), parts = [tube(low, seat, .018, GREEN), tube(low, head, .021, GREEN), tube(v(0, .72, -.222), top, .018, GREEN), tube(v(0, .67, .428), v(0, .86, .372), .023, GREEN, 10), tube(seat, v(0, .93, -.275), .013, METAL)];
  for (const s of [.052, -.052]) parts.push(tube(low.clone().setX(s * .6), v(s, WHEEL, REAR), .011, GREEN, 6), tube(v(s * .3, .73, -.228), v(s, WHEEL, REAR), .009, GREEN, 6), tube(v(s * 1.2, .735, -.34), v(s, WHEEL, REAR), .006, BLACK, 5), tube(v(s * 1.2, .738, -.30), v(s * 1.2, .738, -.72), .006, BLACK, 5));
  parts.push(tint(new THREE.SphereGeometry(1, 14, 8).scale(.085, .035, .115).translate(0, .952, -.325), LEATHER), tint(new THREE.SphereGeometry(1, 12, 8).scale(.034, .026, .13).translate(0, .955, -.215), LEATHER), box(.09, .008, .40, v(0, .744, -.52), BLACK), box(.07, .05, .03, v(0, .70, -.735), 0x9c1410), guard(REAR, .55, 3.0), box(.014, .05, .36, v(.075, .315, -.27), BLACK)); return mergeGeometries(parts);
}
/** Fork, guard, handlebar and lamp, measured from the lower end of the steering axis. */
function forkShape() {
  const parts = [tube(v(0, .64, .435), v(0, .985, .335), .014, METAL)]; for (const s of [.055, -.055]) parts.push(bent([v(s * .5, .675, .432), v(s, .60, .46), v(s, .46, .52), v(s, WHEEL, FRONT)], .011, GREEN));
  parts.push(bent([v(-.285, 1.045, .165), v(-.255, 1.06, .24), v(-.15, 1.035, .345), v(0, 1.0, .355), v(.15, 1.035, .345), v(.255, 1.06, .24), v(.285, 1.045, .165)], .011, METAL), tube(v(-.292, 1.043, .135), v(-.268, 1.056, .235), .017, LEATHER, 9), tube(v(.292, 1.043, .135), v(.268, 1.056, .235), .017, LEATHER, 9), guard(FRONT, .5, 2.5), tint(new THREE.CylinderGeometry(.034, .024, .06, 12).rotateX(Math.PI / 2).translate(0, .93, .43), BLACK), tint(new THREE.CircleGeometry(.03, 12).translate(0, .93, .4605), 0xfff2d0)); return mergeGeometries(parts).translate(0, -HEAD.y, -HEAD.z);
}
function crankShape() { const { arm } = CRANK, parts = [tint(new THREE.TorusGeometry(.082, .006, 6, 28).rotateY(Math.PI / 2).translate(.062, 0, 0), METAL), tint(new THREE.CylinderGeometry(.017, .017, .15, 10).rotateZ(Math.PI / 2), METAL)]; for (const s of [1, -1]) { parts.push(tube(v(s * .078, 0, 0), v(s * .083, -s * arm, 0), .009, METAL, 6)); } for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; parts.push(tube(v(.062, 0, 0), v(.062, Math.sin(a) * .08, Math.cos(a) * .08), .005, METAL, 5)); } return mergeGeometries(parts); }
const pedalShape = () => box(.095, .018, .075, v(0, 0, 0), BLACK);

const shapes = () => ({ frame: frameShape(), fork: forkShape(), wheel: wheelShape(), crank: crankShape(), pedal: pedalShape() });
const metal = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .36, metalness: .25, side: THREE.DoubleSide });

/** Frame, fork, back and front wheel, crank and both pedals: one shape, each corner knows its part and every part has its own place. Two drawing calls for everything. */
const PARTS = 7, PLACED = `attribute float part; uniform mat4 parts[${PARTS}];`;
/** The bicycle under the rider: everything on it turns. */
export class Bike {
  readonly group = new THREE.Group(); private readonly parts = Array.from({ length: PARTS }, () => new THREE.Matrix4()); private phase = 1; private roll = 0; private stand = 1; private readonly trash: { dispose(): void }[] = []; private readonly m = new THREE.Matrix4(); private readonly axis = new THREE.Vector3(0, Math.cos(TILT), -Math.sin(TILT));
  constructor(cast: Cast) {
    const s = shapes(), list = [s.frame, s.fork, s.wheel, s.wheel, s.crank, s.pedal, s.pedal].map((g, i) => { const one = g.index ? g.toNonIndexed() : g.clone(); one.setAttribute("part", new THREE.BufferAttribute(new Float32Array(one.attributes.position.count).fill(i), 1)); return one; }), whole = mergeGeometries(list), parts = { value: this.parts };
    const paint = patch(metal(), "bike", { parts }, shader => { shader.vertexShader = swap(shader.vertexShader, [["#include <common>", `#include <common>\n${PLACED}`], ["#include <beginnormal_vertex>", "mat4 pm = parts[int(part + .5)]; vec3 objectNormal = mat3(pm) * normal;"], ["#include <begin_vertex>", "vec3 transformed = (pm * vec4(position, 1.)).xyz;"]]); });
    const dark = flatShadow({ key: "bike", head: PLACED, body: "transformed = (parts[int(part + .5)] * vec4(position, 1.)).xyz;", uniforms: { parts } }, cast), body = new THREE.Mesh(whole, paint), shadow = new THREE.Mesh(whole, dark);
    body.receiveShadow = true; shadow.renderOrder = 2; body.frustumCulled = shadow.frustumCulled = false; this.group.add(body, shadow); this.group.visible = false; this.trash.push(whole, paint, dark, ...list, ...Object.values(s));
  }
  private pose(steer: THREE.Quaternion) {
    const [, fork, back, front, crank, ...pedals] = this.parts, { m } = this; fork.makeRotationFromQuaternion(steer).setPosition(0, HEAD.y, HEAD.z); back.makeRotationX(this.roll).setPosition(0, WHEEL, REAR); front.copy(fork).multiply(m.makeRotationX(this.roll).setPosition(0, WHEEL - HEAD.y, FRONT - HEAD.z)); crank.makeRotationX(this.phase).setPosition(0, CRANK.y, CRANK.z);
    pedals.forEach((p, i) => p.copy(crank).multiply(m.makeRotationX(-this.phase).setPosition(i ? -.135 : .135, (i ? 1 : -1) * CRANK.arm, 0)));
  }
  /** Turns wheels, crank and bar, and says where the rider sits. `turn` is the angle of the bar, `works` whether the rider pedals. */
  update(dt: number, speed: number, turn: number, works: boolean): Seat {
    this.roll = (this.roll + speed * dt / WHEEL) % (Math.PI * 2); if (works) this.phase += speed * dt / GEAR * Math.PI * 2; this.stand += ((speed < .5 ? 1 : 0) - this.stand) * (dt ? 1 - Math.exp(-dt * 6) : 1);
    const steer = new THREE.Quaternion().setFromAxisAngle(this.axis, turn); this.pose(steer);
    const still = this.stand, foot = (side: 1 | -1) => { const a = this.phase + (side > 0 ? Math.PI : 0), down = v(side * .125, CRANK.y + Math.cos(a) * CRANK.arm + .122, CRANK.z + Math.sin(a) * CRANK.arm - .085); return side > 0 ? down.lerp(v(.24, .10, .02), still) : down; };
    const hand = (side: 1 | -1) => v(side * .285, 1.045, .165).sub(v(0, HEAD.y, HEAD.z)).applyQuaternion(steer).add(v(-side * -.004, HEAD.y + .055, HEAD.z - .065)), toe = (side: 1 | -1) => .16 + .16 * Math.sin(this.phase + (side > 0 ? Math.PI : 0) + .6);
    const bob = Math.sin(this.phase * 2) * .006 * (works ? 1 : 0); return { hips: v(-.02 * still, 1.035 - .10 * still, -.265 + .27 * still).add(v(Math.sin(this.phase) * .008, bob, 0)), feet: [foot(1), foot(-1)], hands: [hand(1), hand(-1)], toes: [toe(1) * (1 - still), toe(-1)], lean: .33 - .14 * still, look: turn * .5 };
  }
  dispose() { this.trash.forEach(t => t.dispose()); }
}

export type Stand = Spot & { turn: number };
/** Bicycles waiting at the kerb. The one you take disappears here and appears under you. */
export class BikeRack {
  readonly group = new THREE.Group(); private readonly home: Stand[]; private readonly body: THREE.InstancedMesh; private readonly shadow: THREE.InstancedMesh; private readonly lit: THREE.InstancedBufferAttribute; private readonly trash: { dispose(): void }[]; private readonly dummy = new THREE.Object3D();
  constructor(private readonly world: World, readonly stands: Stand[], private readonly rise: (at: Spot) => { sun: number; slope: number }) {
    this.home = stands.map(s => ({ ...s }));
    const s = shapes(), at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.clone().translate(x, y, z), whole = mergeGeometries([s.frame, at(s.fork, 0, HEAD.y, HEAD.z), at(s.wheel, 0, WHEEL, REAR), at(s.wheel, 0, WHEEL, FRONT), at(s.crank, 0, CRANK.y, CRANK.z), at(s.pedal, .135, CRANK.y - CRANK.arm, CRANK.z), at(s.pedal, -.135, CRANK.y + CRANK.arm, CRANK.z), tube(v(.03, .29, -.10), v(.15, .01, -.17), .008, METAL, 6)]), paint = metal(), dark = flatShadow({ key: "rack" });
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(stands.length * 2), 2); whole.setAttribute("lit", this.lit); this.body = new THREE.InstancedMesh(whole, paint, stands.length); this.shadow = new THREE.InstancedMesh(whole, dark, stands.length); this.shadow.instanceMatrix = this.body.instanceMatrix; this.shadow.renderOrder = 2; this.body.receiveShadow = true; this.body.frustumCulled = this.shadow.frustumCulled = false; this.group.add(this.body, this.shadow); this.trash = [whole, paint, dark, this.body, this.shadow, ...Object.values(s)]; this.place(-1);
  }
  /** `taken` is the bicycle in use. Those far away are left out. */
  place(taken: number, eye?: Spot) {
    const d = this.dummy; let n = 0; this.stands.forEach((s, i) => { if (i === taken || eye && Math.hypot(s.x - eye.x, s.z - eye.z) > 70) return; const l = this.rise(s); d.position.set(s.x, this.world.height(s.x, s.z), s.z); d.rotation.set(0, s.turn, -.10, "YXZ"); d.updateMatrix(); this.body.setMatrixAt(n, d.matrix); this.lit.setXY(n++, l.sun, l.slope); }); this.body.count = this.shadow.count = n; this.body.instanceMatrix.needsUpdate = this.lit.needsUpdate = true;
  }
  /** Everything back to where it stood at the beginning. */
  tidy() { this.stands.forEach((s, i) => Object.assign(s, this.home[i])); }
  patches(p: Patches, taken: number) { this.stands.forEach((s, i) => { if (i !== taken) p.add(s.x, this.world.height(s.x, s.z), s.z, s.turn, .22, .85); }); }
  near(p: Spot, within: number) { let best = -1, off = within; this.stands.forEach((s, i) => { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < off) { off = d; best = i; } }); return best; }
  dispose() { this.trash.forEach(t => t.dispose()); }
}

export type Ride = { speed: number; heading: number; yaw: number };
export const TOP = 8.2;
/** How a bicycle goes: it needs time to get going, rolls on, and turns wider the faster it is. */
export function ride(now: Ride, aim: number, wanted: number, dt: number): Ride {
  const off = angle(now.heading, aim), goal = Math.min(wanted, Math.abs(off) > 2.1 ? 1.8 : Math.abs(off) > 1.1 ? 3.4 : TOP), change = goal - now.speed, speed = Math.max(0, now.speed + Math.max((wanted ? -4.2 : -1.7) * dt, Math.min(1.9 * dt, change)));
  const most = Math.min(1.9, 4 / Math.max(speed, .5)) * Math.min(1, speed / .8), yaw = now.yaw + (Math.max(-most, Math.min(most, off * 2.4)) - now.yaw) * (1 - Math.exp(-dt * 7)); return { speed, yaw, heading: now.heading + yaw * dt };
}
/** Leaning into the bend, and the angle of the bar that belongs to it. */
export const leaning = (r: Ride) => ({ lean: Math.atan(r.speed * r.yaw / 9.81), bar: Math.max(-.6, Math.min(.6, Math.atan(r.yaw * (FRONT - REAR) / Math.max(1.1, r.speed)))) });
