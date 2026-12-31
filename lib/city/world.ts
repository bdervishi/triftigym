import type { Street } from "./pack";
/** Where the ground, the houses and the sun are. Positions in metres: x east, z south, measured from the middle of the window. */
export type Spot = { x: number; z: number };
/** Low evening sun in the north-west, straight along the street. */
export const SUN = (() => { const [x, y, z] = [-0.7, 0.158, -0.63], l = Math.hypot(x, y, z); return [x / l, y / l, z / l] as const; })();

const ease = (t: number) => { const k = Math.min(1, t); return k * k * (3 - 2 * k); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export class World {
  readonly half: number;
  constructor(readonly street: Pick<Street, "area" | "ground" | "roofs" | "size">) { this.half = street.size / 2; }
  private blend(x: number, z: number, scale: number, wide: number, shift: number, read: (i: number) => number) {
    const fit = (v: number) => Math.min(wide - 1.001, Math.max(0, (v + this.half) * scale - shift)), u = fit(x), v = fit(z), i = Math.floor(u), j = Math.floor(v), at = j * wide + i;
    return mix(mix(read(at), read(at + 1), u - i), mix(read(at + wide), read(at + wide + 1), u - i), v - j);
  }
  height(x: number, z: number) { const { ground, size } = this.street; return this.blend(x, z, .5, size / 2 + 1, 0, i => ground[i] / 100) + this.pavement(x, z) * .1; }
  /** 0 on the road, 1 on the pavement. The kerb rises over a hand's breadth. */
  pavement(x: number, z: number) { return Math.min(1, Math.max(0, .5 - this.kerb(x, z) * 5)); }
  kerb(x: number, z: number) { const { area, size } = this.street; return this.blend(x, z, 2, size * 2, .5, i => (area[i * 4] - 128) / 20); }
  /** Metres to the nearest house, at most about 16. Zero inside. */
  room(x: number, z: number) { const { area, size } = this.street; return this.blend(x, z, 2, size * 2, .5, i => area[i * 4 + 1] / 16); }
  /** Moves as far as the walls allow: in front of a house you slide along it instead of stopping dead. */
  walk(from: Spot, dx: number, dz: number, body = .55): Spot {
    let { x, z } = from; const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .2));
    for (let i = 0; i < steps; i++) {
      x += dx / steps; z += dz / steps;
      const missing = body - this.room(x, z);
      if (missing > 0) { const gx = this.room(x + .5, z) - this.room(x - .5, z), gz = this.room(x, z + .5) - this.room(x, z - .5), l = Math.hypot(gx, gz) || 1; x += gx / l * missing; z += gz / l * missing; }
    }
    return this.room(x, z) < .1 ? from : { x, z };
  }
  /** Does the sun reach this point? Looks along the roofs towards the sun. */
  sunny(x: number, y: number, z: number) {
    const { roofs, size } = this.street;
    for (let t = 1.5; t < 260; t += t < 40 ? 1 : 2.5) {
      const px = Math.floor(x + SUN[0] * t + this.half), pz = Math.floor(z + SUN[2] * t + this.half);
      if (px < 0 || pz < 0 || px >= size || pz >= size) return true;
      if (roofs[pz * size + px] / 2 > y + SUN[1] * t) return false;
    }
    return true;
  }
}

/** The way of the thread: a smooth line through a few corners, sampled every half metre. */
export class Way {
  readonly points: Spot[] = []; readonly length: number;
  constructor(corners: Spot[], sway = 0) {
    const raw: Spot[] = [];
    corners.slice(1).forEach((b, i) => {
      const a = corners[i], before = corners[i - 1] ?? a, after = corners[i + 2] ?? b, n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 4);
      for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, f = (p: number, q: number, r: number, s: number) => .5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3); raw.push({ x: f(before.x, a.x, b.x, after.x), z: f(before.z, a.z, b.z, after.z) }); }
    });
    let gone = 0, next = 0;
    raw.forEach((p, i) => {
      const q = raw[i + 1] ?? p, l = Math.hypot(q.x - p.x, q.z - p.z);
      while (l && next <= gone + l) { const t = (next - gone) / l, o = Math.sin(next * .09) * sway * ease(next / 24); this.points.push({ x: mix(p.x, q.x, t) - (q.z - p.z) / l * o, z: mix(p.z, q.z, t) + (q.x - p.x) / l * o }); next += .5; }
      gone += l;
    });
    this.length = (this.points.length - 1) / 2;
  }
  at(metres: number): Spot { const u = Math.min(this.points.length - 1.001, Math.max(0, metres * 2)), i = Math.floor(u), a = this.points[i], b = this.points[i + 1]; return { x: mix(a.x, b.x, u - i), z: mix(a.z, b.z, u - i) }; }
  /** How far along the way is the closest point, and how far off is it? */
  nearest(p: Spot) { let at = 0, off = Infinity; this.points.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < off) { off = d; at = i / 2; } }); return { at, off }; }
}
/** The same way, but on the right side of the road, as far from the kerb as wanted. At crossings and on the square it stays as it is. */
export function keepRight(world: World, corners: Spot[], from: number, wanted: number) {
  const rough = new Way(corners), shift: number[] = [], n = Math.floor(rough.length / 4), side = (t: number) => { const a = rough.at(t - 1), b = rough.at(t + 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { ...rough.at(t), dx: (b.x - a.x) / l, dz: (b.z - a.z) / l }; };
  for (let i = 0; i <= n; i++) { const p = side(i * 4); let o = 0; while (o < 7 && world.kerb(p.x - p.dz * o, p.z + p.dx * o) > wanted) o += .05; shift.push(o < 3.1 && i * 4 < from ? o : NaN); }
  const known = shift.map((o, i) => { if (!Number.isNaN(o)) return o; const a = shift.slice(0, i).findLast(q => !Number.isNaN(q)), b = shift.slice(i).find(q => !Number.isNaN(q)); return b === undefined ? 0 : a === undefined ? b : (a + b) / 2; });
  const soft = known.map((_, i) => { let sum = 0, w = 0; for (let k = -2; k <= 2; k++) if (known[i + k] !== undefined) { sum += known[i + k] * (3 - Math.abs(k)); w += 3 - Math.abs(k); } return sum / w; });
  return new Way(soft.map((o, i) => { const p = side(i * 4); return { x: p.x - p.dz * o, z: p.z + p.dx * o }; }));
}
