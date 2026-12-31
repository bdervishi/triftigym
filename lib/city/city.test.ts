import { readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { leaning, ride, TOP, type Ride } from "./bike";
import { Cars } from "./cars";
import { Crowd } from "./crowd";
import { around } from "./lanes";
import { reach, stride, strideLength } from "./rig";
import { Patches } from "./shade";
import { readStreet, STREET_BYTES, undoSteps } from "./pack";
import { PLACES } from "./places";
import { Pace, QUALITIES } from "./quality";
import { keepRight, Way, World } from "./world";

const raw = gunzipSync(readFileSync("public/stadt/strasse-2.bin")), street = readStreet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), world = new World(street);
const spot = (x: number, y: number) => ({ x: x - street.centre[0], z: -y - street.centre[1] });

describe("street file", () => {
  it("has the size the loading bar expects", () => expect(statSync("public/stadt/strasse-2.bin").size).toBe(STREET_BYTES));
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
describe("bicycle", () => {
  const go = (r: Ride, aim: number, wanted: number, seconds: number) => { for (let i = 0; i < seconds * 60; i++) r = ride(r, aim, wanted, 1 / 60); return r; }, rest: Ride = { speed: 0, heading: 0, yaw: 0 };
  it("gets going slowly, keeps its top speed and rolls out", () => { expect(go(rest, 0, TOP, 1).speed).toBeLessThan(2.2); const fast = go(rest, 0, TOP, 8); expect(fast.speed).toBeCloseTo(TOP, 1); expect(go(fast, 0, 0, 1).speed).toBeGreaterThan(5); expect(go(fast, 0, 0, 8).speed).toBe(0); });
  it("does not turn on the spot and turns wider when it is fast", () => { expect(ride(rest, 1, 0, 1 / 60).heading).toBe(0); const slow = go(go(rest, 0, 2, 4), 1, 2, .5), fast = go(go(rest, 0, TOP, 8), 1, TOP, .5); expect(slow.heading).toBeGreaterThan(fast.heading); expect(fast.heading).toBeGreaterThan(0); });
  it("comes around when one steers backwards, and leans into the bend", () => { expect(Math.cos(go(go(rest, 0, 5, 4), Math.PI - .1, 5, 6).heading)).toBeLessThan(-.9); expect(leaning({ speed: 5, heading: 0, yaw: .6 }).lean).toBeGreaterThan(.2); expect(leaning({ speed: 5, heading: 0, yaw: -.6 }).bar).toBeLessThan(0); });
  it("keeps the length of arms and legs, also when the target is too far", () => { const root = new THREE.Vector3(0, 1, 0), pole = new THREE.Vector3(0, 0, 1); for (const y of [.9, .4, -2]) { const [a, b] = reach(root, new THREE.Vector3(.1, y, .2), .43, .415, pole); expect(a.length()).toBeCloseTo(1); expect(b.length()).toBeCloseTo(1); expect(a.z).toBeGreaterThan(0); } const [a, b] = reach(root, new THREE.Vector3(.1, .4, .2), .43, .415, pole); expect(root.addScaledVector(a, .43).addScaledVector(b, .415).distanceTo(new THREE.Vector3(.1, .4, .2))).toBeLessThan(1e-6); });
});
describe("life in the street", () => {
  const corners = ([[369, 668], [340, 698], [304.5, 735], [268, 768], [236, 797], [214, 813], [196, 824]] as const).map(([x, y]) => spot(x, y)), way = keepRight(world, corners, 152, 1.45), start = way.at(45), next = way.at(46);
  const beside = (side: number) => { let o = 0; const at = () => ({ x: start.x - (next.z - start.z) * o * side, z: start.z + (next.x - start.x) * o * side }); while (world.kerb(at().x, at().z) > -1.2) o += .1; return at(); };
  const lane = around(world, beside(1), 3.05)!, walks = [around(world, beside(1), -1.45)!, around(world, beside(-1), -1.45)!], nobody = { x: 1e5, z: 1e5 }, look = { x: 0, z: 1 };
  it("the thread keeps to the right side of the road", () => { for (let t = 10; t < 80; t += 5) { const p = way.at(t); expect(world.kerb(p.x, p.z)).toBeGreaterThan(.8); expect(world.kerb(p.x, p.z)).toBeLessThan(2.4); } });
  it("cars and people go around whole blocks, cars in the direction of the thread on its side", () => {
    expect(lane.length).toBeGreaterThan(200); for (let s = 0; s < 60; s += 3) { const p = lane.at(lane.nearest(start).at - 20 + s); expect(world.kerb(p.x, p.z)).toBeGreaterThan(1); } for (const w of walks) for (let s = 0; s < w.length; s += 2) { const p = w.at(s); expect(world.kerb(p.x, p.z)).toBeLessThan(-.5); expect(world.room(p.x, p.z)).toBeGreaterThan(.7); }
    const at = lane.nearest(start).at, a = lane.at(at), b = lane.at(at + 1); expect((b.x - a.x) * (next.x - start.x) + (b.z - a.z) * (next.z - start.z)).toBeGreaterThan(.4);
  });
  it("a car stops for somebody in its lane and drives on afterwards", () => {
    const at = lane.nearest(start).at, cars = new Cars(world, street.cars, [], [{ loop: lane, at: at - 30 }]), patches = new Patches(20), me = { ...lane.at(at), r: .35 }; let nearest = 99;
    for (let i = 0; i < 60 * 12; i++) { cars.update(1 / 60, [me], nobody, look, patches); nearest = Math.min(nearest, ...cars.bodies.map(b => Math.hypot(b.x - me.x, b.z - me.z))); } expect(nearest).toBeGreaterThan(1.4); expect(cars.cars[0].speed).toBeLessThan(.05); for (let i = 0; i < 60 * 4; i++) cars.update(1 / 60, [], nobody, look, patches); expect(cars.cars[0].speed).toBeGreaterThan(3);
  });
  it("people walk past somebody who stands in their way, and never through a house", () => {
    const crowd = new Crowd(world, street, walks, 12, start), patches = new Patches(40), me = { ...walks[0].at(walks[0].nearest(start).at), r: .35 }; let close = 99;
    for (let i = 0; i < 60 * 40; i++) { crowd.update(1 / 60, 12, me, nobody, look, patches); for (const p of crowd.people) { if (p.shown > .5) close = Math.min(close, Math.hypot(p.x - me.x, p.z - me.z)); if (world.room(p.x, p.z) < .3) throw new Error("in a house"); } } expect(close).toBeGreaterThan(.45);
  });
});
describe("studios", () => {
  it.each(PLACES)("$name stands at a straight house wall next to the way, with room in front", place => {
    const [a, b] = place.wall.map(([x, y]) => spot(x, y)), l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l; expect(l).toBeGreaterThanOrEqual(place.wide);
    for (let x = .5; x < place.wide; x += 1) { const at = (z: number) => [a.x + dx * x - dz * z, a.z + dz * x + dx * z] as const; expect(world.room(...at(-.4))).toBeLessThan(.4); expect(world.room(...at(1.5))).toBeGreaterThan(1); }
  });
});
