import type { Spot, World } from "./world";
/** A closed way around a block of houses. The block lies on the right hand, so cars on it drive on the right side of the road. */
export class Loop {
  readonly length: number; private readonly limits: Float32Array;
  constructor(readonly points: Spot[], readonly step: number) {
    this.length = points.length * step; const n = points.length, v = this.limits = new Float32Array(n), far = Math.round(2.5 / step);
    for (let i = 0; i < n; i++) { const a = points[(i - far + n) % n], b = points[i], c = points[(i + far) % n], bend = Math.abs(angle(Math.atan2(b.x - a.x, b.z - a.z), Math.atan2(c.x - b.x, c.z - b.z))); v[i] = Math.min(8.3, Math.max(2.4, Math.sqrt(2.4 * far * step / Math.max(.01, bend)))); }
    for (let i = 2 * n; i--;) v[i % n] = Math.min(v[i % n], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * 1.7 * step)); // brake early enough for the next bend
  }
  at(metres: number): Spot { const n = this.points.length, u = ((metres / this.step) % n + n) % n, i = Math.floor(u), a = this.points[i], b = this.points[(i + 1) % n], t = u - i; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; }
  /** Highest comfortable speed here, in metres per second. */
  limit(metres: number) { const n = this.points.length; return this.limits[Math.floor(((metres / this.step) % n + n) % n)]; }
  nearest(p: Spot) { let at = 0, off = Infinity; this.points.forEach((q, i) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < off) { off = d; at = i * this.step; } }); return { at, off }; }
}
export const angle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Feels its way along the kerb of the block next to `from` until it is back at the start. Null when it does not get around. */
export function around(world: World, from: Spot, out: number, level = -1.2, step = .5): Loop | null {
  let { x, z } = from;
  const slope = () => { const a = world.kerb(x + .5, z) - world.kerb(x - .5, z), b = world.kerb(x, z + .5) - world.kerb(x, z - .5), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
  const settle = () => { for (let k = 0; k < 4; k++) { const [a, b] = slope(), miss = (level - world.kerb(x, z)) * .8; x += a * miss; z += b * miss; } };
  settle(); const line: Spot[] = [{ x, z }];
  for (;;) { const [a, b] = slope(); x -= b * step; z += a * step; settle(); if (line.length > 20 && Math.hypot(x - line[0].x, z - line[0].z) < step * 1.1) break; line.push({ x, z }); if (line.length > 3000) return null; }
  const n = line.length, wide = 5, soft = line.map((_, i) => { let sx = 0, sz = 0; for (let k = -wide; k <= wide; k++) { const p = line[(i + k + n) % n]; sx += p.x; sz += p.z; } return { x: sx / (2 * wide + 1), z: sz / (2 * wide + 1) }; });
  const normal = soft.map((_, i) => { const a = soft[(i - 3 + n) % n], b = soft[(i + 3) % n], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.z - a.z) / l, z: -(b.x - a.x) / l }; });
  // in narrow streets the lane moves closer to the kerb, so two cars can pass each other
  const room = soft.map((p, i) => { if (out < 0) return out; const at = (o: number) => world.kerb(p.x + normal[i].x * (o - level), p.z + normal[i].z * (o - level)); let wide = .6; while (wide < 2 * out + 2.6 && at(wide) > 0) wide += .2; return Math.max(1.15, Math.min(out, wide / 2 - 1.25)); });
  const nearby = (list: number[], reach: number, sum: (part: number[]) => number) => list.map((_, i) => sum(Array.from({ length: 2 * reach + 1 }, (_, k) => list[(i + k - reach + n) % n]))), calm = out < 0 ? room : nearby(nearby(room, 9, part => Math.min(...part)), 9, part => part.reduce((a, b) => a + b, 0) / part.length);
  const shifted = soft.map((p, i) => ({ x: p.x + normal[i].x * (calm[i] - level), z: p.z + normal[i].z * (calm[i] - level) }));
  // where the block has a notch, the shifted line would tie a small knot: points that came too close to the kerb are left out
  const clean = out < 0 ? shifted : shifted.filter((p, i) => world.kerb(p.x, p.z) > calm[i] - .3), m = clean.length, moved = clean.map((_, i) => { let x = 0, z = 0; for (let k = -3; k <= 3; k++) { const p = clean[(i + k + m) % m]; x += p.x / 7; z += p.z / 7; } return { x, z }; });
  // even steps again: the outer way is longer than the inner one
  const even: Spot[] = []; let left = 0; moved.forEach((p, i) => { const q = moved[(i + 1) % m], l = Math.hypot(q.x - p.x, q.z - p.z); while (left < l) { even.push({ x: p.x + (q.x - p.x) * left / l, z: p.z + (q.z - p.z) * left / l }); left += step; } left -= l; });
  return new Loop(even, step);
}
