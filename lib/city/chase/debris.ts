import * as THREE from "three";
import type { World } from "../world";
import { LOOSE } from "./balance";
/** Things that fly, tumble, stay where they fall and are pushed away by cars. Small on purpose: boxes touch the ground with their corners, and each other like balls. */
export type Sort = "gate" | "cone" | "carton" | "ball";
export const HALF: Record<Sort, [number, number, number]> = { gate: [.95, .26, .09], cone: [.15, .25, .15], carton: [.24, .18, .19], ball: [.36, .36, .36] };
export type Loose = { sort: Sort; p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; half: [number, number, number]; /** Seconds at rest; asleep after a while. */ rest: number; awake: boolean; /** 0 to 1, for appearing and vanishing. */ size: number; leaving: boolean; tint: number; /** Hazard or carton stack it stands for. */ of: object | null; sun: number };
/** Something heavy that moves through: a car or the rider. */
export type Pusher = { x: number; z: number; vx: number; vz: number; r: number; high: number };
const CORNERS = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [x, y, z] as const)));

export class Debris {
  readonly list: Loose[] = []; private readonly r = new THREE.Vector3(); private readonly at = new THREE.Vector3(); private readonly push = new THREE.Vector3(); private readonly spin = new THREE.Quaternion();
  constructor(private readonly world: Pick<World, "height" | "room">, private readonly most = LOOSE) {}
  add(sort: Sort, x: number, z: number, up: number, turn: number, of: object | null = null, scale = 1): Loose {
    const half = HALF[sort].map(n => n * scale) as Loose["half"], one: Loose = { sort, p: new THREE.Vector3(x, this.world.height(x, z) + half[1] + up, z), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), v: new THREE.Vector3(), w: new THREE.Vector3(), half, rest: 9, awake: false, size: 0, leaving: false, tint: 0, of, sun: 1 };
    this.list.push(one); while (this.list.length > this.most) { const old = this.list.findIndex(b => !b.of && b !== one); this.list.splice(old < 0 ? 0 : old, 1); } return one;
  }
  kick(b: Loose, vx: number, vy: number, vz: number, spin: number) { b.awake = true; b.rest = 0; b.v.set(b.v.x + vx, b.v.y + vy, b.v.z + vz); b.w.set(b.w.x + vz * spin, b.w.y + (vx - vz) * spin * .5, b.w.z - vx * spin); }
  /** Returns what a pusher has touched for the first time. */
  step(dt: number, pushers: readonly Pusher[]): Loose[] {
    const touched: Loose[] = [];
    for (let i = this.list.length; i--;) {
      const b = this.list[i]; b.size = Math.min(1, Math.max(0, b.size + (b.leaving ? -dt : dt) * 3.5)); if (b.leaving && !b.size) { this.list.splice(i, 1); continue; }
      for (const o of pushers) { const dx = b.p.x - o.x, dz = b.p.z - o.z, d = Math.hypot(dx, dz), min = o.r + Math.min(b.half[0], .5); if (d > min || b.p.y - b.half[1] > o.high + this.world.height(o.x, o.z)) continue; const nx = dx / (d || 1), nz = dz / (d || 1), toward = (o.vx - b.v.x) * nx + (o.vz - b.v.z) * nz; if (toward < .25) continue; if (!b.awake) touched.push(b); this.kick(b, nx * toward * 1.25 + o.vx * .2, Math.min(3, toward * .35), nz * toward * 1.25 + o.vz * .2, 1.1); }
    }
    for (const b of this.list) if (b.awake) { const parts = Math.min(3, Math.ceil(dt / .012)); for (let k = 0; k < parts; k++) this.move(b, dt / parts); }
    this.apart(); return touched;
  }
  private move(b: Loose, dt: number) {
    const { world, r, at, push } = this; b.v.y -= 9.81 * dt; b.p.addScaledVector(b.v, dt); const s = b.w.length(); if (s > 1e-4) b.q.premultiply(this.spin.setFromAxisAngle(r.copy(b.w).divideScalar(s), Math.min(s, 22) * dt)).normalize();
    const ball = b.sort === "ball", size = (b.half[0] + b.half[1] + b.half[2]) / 3, inertia = ball ? .5 * size * size : .9 * size * size, bounce = ball ? .68 : .24, grip = ball ? .5 : .55, ground = world.height(b.p.x, b.p.z); let deep = 0, points = 0;
    const touch = () => {
      const under = ground - (b.p.y + r.y); if (under < 0) return; deep = Math.max(deep, under); points++; at.copy(b.w).cross(r).add(b.v); if (at.y > 0) return;
      const j = -at.y * (1 + (at.y < -.7 ? bounce : 0)) / (1 + (r.x * r.x + r.z * r.z) / inertia), side = Math.hypot(at.x, at.z), rub = Math.min(grip * j, side / (1 + r.lengthSq() / inertia)); push.set(side ? -at.x / side * rub : 0, j, side ? -at.z / side * rub : 0); b.v.add(push); b.w.add(at.copy(r).cross(push).divideScalar(inertia));
    };
    if (ball) { r.set(0, -b.half[1], 0); touch(); } else for (const [x, y, z] of CORNERS) { r.set(x * b.half[0], y * b.half[1], z * b.half[2]).applyQuaternion(b.q); touch(); }
    b.p.y += deep; const nearly = points && b.v.lengthSq() < .4 && b.w.lengthSq() < 1.6, calm = Math.exp(-dt * (nearly ? (ball ? 1.5 : 9) : points ? (ball ? .35 : 2.4) : .1)); b.w.multiplyScalar(calm); if (points) { b.v.x *= calm; b.v.z *= calm; }
    if (world.room(b.p.x, b.p.z) < .35) { const gx = world.room(b.p.x + .4, b.p.z) - world.room(b.p.x - .4, b.p.z), gz = world.room(b.p.x, b.p.z + .4) - world.room(b.p.x, b.p.z - .4), l = Math.hypot(gx, gz) || 1, into = (b.v.x * gx + b.v.z * gz) / l; b.p.x += gx / l * .06; b.p.z += gz / l * .06; if (into < 0) { b.v.x -= gx / l * into * 1.5; b.v.z -= gz / l * into * 1.5; } }
    b.rest = b.v.lengthSq() < .05 && b.w.lengthSq() < .35 && points ? b.rest + dt : 0; if (b.rest > .35) { b.awake = false; b.v.set(0, 0, 0); b.w.set(0, 0, 0); }
  }
  private apart() {
    for (let i = 0; i < this.list.length; i++) { const a = this.list[i]; for (let k = i + 1; k < this.list.length; k++) { const b = this.list[k]; if (!a.awake && !b.awake) continue; const ra = Math.min(a.half[0], a.half[1]) * 1.15, rb = Math.min(b.half[0], b.half[1]) * 1.15, d = this.r.copy(b.p).sub(a.p), l = d.length(), miss = ra + rb - l; if (miss <= 0 || l < 1e-4) continue; d.divideScalar(l); const into = b.v.dot(d) - a.v.dot(d); for (const [o, s] of [[a, -1], [b, 1]] as const) { if (!o.awake) { if (into > -1) continue; o.awake = true; o.rest = 0; } o.p.addScaledVector(d, s * miss * .4); if (into < 0) o.v.addScaledVector(d, -s * into * .6); } } }
  }
  /** What is left standing of the last leg makes room; what has been knocked over stays. */
  clear() { for (const b of this.list) if (b.of) { b.leaving = true; b.of = null; } }
}
