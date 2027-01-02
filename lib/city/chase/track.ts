import type { Block } from "../props";
import type { Spot, Way, World } from "../world";
import { STREET } from "./balance";
/**
 * The street as the rules see it: `s` metres along the thread and `c` metres beside it, to the right when riding
 * towards the square. On the way back the same places are met from the other side.
 */
export class Track {
  readonly length = STREET.to - STREET.from; private readonly side: Spot[]; private readonly low: number[]; private readonly high: number[];
  /** Parked cars that can open a door. */
  readonly doors: { s: number; c: number; /** Number of the parked car. */ car: number }[];
  constructor(readonly world: World, readonly way: Way, blocks: readonly Block[], parked: readonly Spot[]) {
    const n = way.points.length;
    this.side = way.points.map((_, i) => { const a = way.points[Math.max(0, i - 5)], b = way.points[Math.min(n - 1, i + 5)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l }; });
    const free = (s: number, c: number) => { const p = this.at(s, c); return world.room(p.x, p.z) > 1 && !blocks.some(b => Math.hypot(b.x - p.x, b.z - p.z) < b.r + .42); };
    const edge = (s: number, to: number) => { let c = 0; const by = Math.sign(to) * .1; while (Math.abs(c + by) <= Math.abs(to) && free(s, c + by)) c += by; return c; };
    // the narrowest place within two metres counts, so nobody rides into something that stands just ahead
    const tight = (list: number[], pick: (...n: number[]) => number) => list.map((_, i) => pick(...list.slice(Math.max(0, i - 2), i + 3))), metres = Array.from({ length: Math.floor(way.length) + 1 }, (_, s) => s);
    this.low = tight(metres.map(s => edge(s, STREET.left)), Math.max); this.high = tight(metres.map(s => edge(s, STREET.right)), Math.min);
    this.doors = parked.map((p, car) => ({ ...this.locate(p), car })).filter(d => d.s > STREET.from + 10 && d.s < STREET.to - 10);
  }
  private beside(s: number) { return this.side[Math.min(this.side.length - 1, Math.max(0, Math.round(s * 2)))]; }
  at(s: number, c: number): Spot { const p = this.way.at(s), n = this.beside(s); return { x: p.x + n.x * c, z: p.z + n.z * c }; }
  /** Direction towards the square, as the figure turns: 0 looks along z. */
  heading(s: number) { const n = this.beside(s); return Math.atan2(n.z, -n.x); }
  locate(p: Spot) { const { at } = this.way.nearest(p), q = this.way.at(at), n = this.beside(at); return { s: at, c: (p.x - q.x) * n.x + (p.z - q.z) * n.z }; }
  /** How far to the left and right one can ride here. */
  edges(s: number): [number, number] { const i = Math.min(this.low.length - 1, Math.max(0, Math.round(s))); return [this.low[i], this.high[i]]; }
}
