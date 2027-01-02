import { around, type Loop } from "./lanes";
import type { Way, World } from "./world";
/** Down one street of the Kreis 4 to the Helvetiaplatz, in LV95 metres without the first digits. */
export const CORNERS: [number, number][] = [[369, 668], [340, 698], [304.5, 735], [268, 768], [236, 797], [214, 813], [196, 824]];
/** One block on each side of the street, before and after the crossing: which piece of the way it lies next to, and on which side. */
const BLOCKS: [number, 1 | -1][] = [[45, 1], [45, -1], [128, 1], [128, -1]];

/** Ways around the four blocks along the street: one in the lane for cars, one on the pavement. */
export function streetLoops(world: World, way: Way): [{ loop: Loop; at: number }[], Loop[]] {
  const lanes: { loop: Loop; at: number }[] = [], walks: Loop[] = [];
  for (const [t, side] of BLOCKS) {
    const a = way.at(t), b = way.at(t + 1), l = Math.hypot(b.x - a.x, b.z - a.z), at = (o: number) => ({ x: a.x - (b.z - a.z) / l * o * side, z: a.z + (b.x - a.x) / l * o * side }); let o = 0; while (o < 14 && world.kerb(at(o).x, at(o).z) > -1.2) o += .1;
    const walk = around(world, at(o), -1.45), lane = around(world, at(o), side > 0 ? 3.05 : 3.55); if (walk) walks.push(walk); if (lane) { const here = lane.nearest(at(0)).at; for (const back of t < 90 ? (side > 0 ? [82, 190] : [30, 150, 260]) : side > 0 ? [60, 230] : [90, 260]) if (back < lane.length - 12) lanes.push({ loop: lane, at: here - back }); }
  }
  return [lanes, walks];
}
