import { readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { stride, strideLength } from "./figure";
import { readStreet, STREET_BYTES, undoSteps } from "./pack";
import { Pace, QUALITIES } from "./quality";
import { Way, World } from "./world";

const raw = gunzipSync(readFileSync("public/stadt/strasse.bin")), street = readStreet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), world = new World(street);
const spot = (x: number, y: number) => ({ x: x - street.centre[0], z: -y - street.centre[1] });

describe("street file", () => {
  it("has the size the loading bar expects", () => expect(statSync("public/stadt/strasse.bin").size).toBe(STREET_BYTES));
  it("adds the steps of a picture up row by row", () => expect([...undoSteps(new Uint8Array([5, 1, 254, 9, 0, 1]), 3)]).toEqual([5, 6, 4, 9, 9, 10]));
  it("holds houses, ground and walker that fit together", () => {
    expect(street.house.position.length % 9).toBe(0); expect(street.house.face.length / 4).toBe(street.house.position.length / 3); expect(street.house.wall.length).toBe(street.house.face.length);
    expect(street.ground.length).toBe(257 * 257); expect(street.roofs.length).toBe(512 * 512);
    const { walker } = street; expect(Math.max(...walker.index)).toBeLessThan(walker.position.length / 3); for (let i = 0; i < walker.weight.length; i += 4) expect(walker.weight[i] + walker.weight[i + 1] + walker.weight[i + 2] + walker.weight[i + 3]).toBe(255);
  });
});
describe("walking", () => {
  it("never enters a house, however hard one runs against it", () => {
    let p = spot(304.5, 735); for (let i = 0; i < 400; i++) p = world.walk(p, .09, .05); expect(world.room(p.x, p.z)).toBeGreaterThan(.4);
  });
  it("slides along a wall instead of sticking to it", () => { let p = spot(304.5, 735); for (let i = 0; i < 400; i++) p = world.walk(p, .09, .05); const a = { ...p }; for (let i = 0; i < 60; i++) p = world.walk(p, .09, -.02); expect(Math.hypot(p.x - a.x, p.z - a.z)).toBeGreaterThan(1); });
  it("knows sun and shade", () => {
    const mid = spot(304.5, 735), above = world.sunny(mid.x, world.height(mid.x, mid.z) + 60, mid.z); expect(above).toBe(true);
    let light = 0, shade = 0; for (let x = -60; x < 60; x += 6) for (let z = -60; z < 60; z += 6) if (world.room(mid.x + x, mid.z + z) > 1) { if (world.sunny(mid.x + x, world.height(mid.x + x, mid.z + z) + 1, mid.z + z)) light++; else shade++; } expect(light).toBeGreaterThan(20); expect(shade).toBeGreaterThan(20);
  });
});
describe("way of the thread", () => {
  const way = new Way([{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 60, z: 20 }]);
  it("has even steps and passes its corners", () => { way.points.slice(1).forEach((p, i) => expect(Math.hypot(p.x - way.points[i].x, p.z - way.points[i].z)).toBeCloseTo(.5, 1)); expect(way.nearest({ x: 30, z: 0 }).off).toBeLessThan(.3); });
  it("finds the place next to a person", () => expect(new Way([{ x: 0, z: 0 }, { x: 60, z: 0 }]).nearest({ x: 10, z: 3 })).toMatchObject({ at: expect.closeTo(10, 0), off: expect.closeTo(3, 1) }));
});
describe("steps", () => {
  it("both legs do the same, half a step apart", () => { const [a, b] = stride(.2, 1, 0), [c, d] = stride(.7, 1, 0); expect(a.hip).toBeCloseTo(d.hip); expect(b.knee).toBeCloseTo(c.knee); });
  it("knees never bend forward and faster steps are longer", () => { for (const run of [0, .5, 1]) for (let p = 0; p < 1; p += .02) for (const leg of stride(p, 1, run)) expect(leg.knee).toBeGreaterThan(-1); expect(strideLength(4)).toBeGreaterThan(strideLength(1.8)); });
});
describe("quality", () => {
  const feed = (pace: Pace, ms: number, pictures: number) => { let changes = 0; for (let i = 0; i < pictures; i++) if (pace.add(ms)) changes++; return changes; };
  it("goes down when a device is too slow, but not below the lowest step", () => { const pace = new Pace(2); feed(pace, 40, 600); expect(pace.step).toBe(0); });
  it("helps a very slow device within seconds", () => { const pace = new Pace(2); feed(pace, 300, 50); expect(pace.step).toBe(0); });
  it("goes up on a fast device", () => { const pace = new Pace(1); feed(pace, 16.7, 2000); expect(pace.step).toBe(QUALITIES.length - 1); });
  it("does not try a step again that was too heavy", () => { const pace = new Pace(2); feed(pace, 30, 80); expect(pace.step).toBe(1); feed(pace, 16.7, 5000); expect(pace.step).toBe(1); });
  it("ignores pauses in the background and reports honest numbers", () => { const pace = new Pace(1, true); feed(pace, 20, 200); pace.add(9000); expect(pace.report()).toMatchObject({ average: 50, slow: 50, quality: "Mittel" }); });
});
