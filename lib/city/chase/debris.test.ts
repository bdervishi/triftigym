import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { LOOSE } from "./balance";
import { Debris, HALF, type Sort } from "./debris";

const flat = { height: () => 0, room: () => 9 }, run = (d: Debris, seconds: number, pushers: Parameters<Debris["step"]>[1] = []) => { for (let i = 0; i < seconds * 60; i++) d.step(1 / 60, pushers); };
describe("loose things", () => {
  it.each(Object.keys(HALF) as Sort[])("a %s that is hit flies, never sinks into the ground and comes to rest", sort => {
    const d = new Debris(flat), b = d.add(sort, 0, 0, 0, .4); d.kick(b, 6, 3, 1, 1.2); let high = 0, low = 9;
    for (let i = 0; i < 60 * 14; i++) { d.step(1 / 60, []); high = Math.max(high, b.p.y); low = Math.min(low, b.p.y); } expect(high).toBeGreaterThan(.5); expect(low).toBeGreaterThan(.05); expect(b.p.x).toBeGreaterThan(1); expect(Number.isFinite(b.p.length() + b.q.length())).toBe(true); expect(b.awake).toBe(false);
  });
  it("boxes come to lie on a side, not on a corner", () => {
    for (let n = 0; n < 12; n++) { const d = new Debris(flat), b = d.add("carton", 0, 0, 0, n); d.kick(b, 4 + n % 3, 2 + n % 4 * .6, n % 5 - 2, 1 + n % 3 * .4); run(d, 9); const up = Math.max(...[[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => Math.abs(new THREE.Vector3(...a as [number, number, number]).applyQuaternion(b.q).y))); expect(up, `throw ${n}`).toBeGreaterThan(.985); }
  });
  it("a car pushes them out of its way", () => { const d = new Debris(flat), b = d.add("gate", 0, 0, 0, 0); let z = -8; for (let i = 0; i < 60 * 3; i++) { z += 6 / 60; d.step(1 / 60, [{ x: .2, z, vx: 0, vz: 6, r: 1, high: 1.3 }]); } expect(Math.hypot(b.p.x, b.p.z)).toBeGreaterThan(2); });
  it("they never become more than the limit, whatever happens", () => { const d = new Debris(flat); for (let i = 0; i < 400; i++) d.kick(d.add("ball", i % 7, i % 5, 1, 0), 1, 2, 0, 1); expect(d.list.length).toBe(LOOSE); });
  it("walls send them back", () => { const d = new Debris({ height: () => 0, room: x => Math.max(0, 3 - x) }), b = d.add("ball", 0, 0, 0, 0); d.kick(b, 9, 1, 0, 1); let far = 0; for (let i = 0; i < 300; i++) { d.step(1 / 60, []); far = Math.max(far, b.p.x); } expect(far).toBeLessThan(3.2); });
});
