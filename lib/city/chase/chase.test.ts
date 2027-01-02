import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { CORNERS, streetLoops } from "../course";
import { Cars } from "../cars";
import { readStreet } from "../pack";
import { buildProps } from "../props";
import { Patches } from "../shade";
import { keepRight, World } from "../world";
import { HAZARDS, LEGS, STARS, STREET, THREAD } from "./balance";
import { Bot } from "./bot";
import { chance, Round, seedOfDay, type Happening, type Input, type Other } from "./round";
import { Track } from "./track";

const raw = gunzipSync(readFileSync("public/stadt/strasse-2.bin")), street = readStreet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), world = new World(street);
const way = keepRight(world, CORNERS.map(([x, y]) => ({ x: x - street.centre[0], z: -y - street.centre[1] })), 152, 1.45), props = buildProps(world, way, []), track = new Track(world, way, props.blocks.filter(b => !props.cars.some(c => Math.hypot(b.x - c.x, b.z - c.z) < 1.5)), props.cars), [lanes] = streetLoops(world, way);
const still: Input = { x: 0, brake: false, hop: false }, nowhere = { x: 1e5, z: 1e5 }, look = { x: 0, z: 1 };

/** A whole round with the real traffic, sixty pictures a second. */
function ride(seed: number, skill: number, watch?: (round: Round, happened: Happening[]) => void) {
  const round = new Round(track, seed), dice = chance(seed + 1), bot = new Bot(skill, dice), cars = new Cars(world, street.cars, [], lanes), patches = new Patches(60); let pictures = 0, met = 0;
  for (; pictures < 60 * 400 && round.phase !== "won" && round.phase !== "lost"; pictures++) {
    if (round.phase === "choose") round.choose(bot.choose(round.offer));
    cars.busy = round.plan.cars; const here = track.at(round.place(round.u), round.c); cars.update(1 / 60, [{ ...here, r: .45 }], nowhere, look, patches);
    const others: Other[] = cars.bodies.filter(b => Math.hypot(b.x - here.x, b.z - here.z) < 24).map(b => { const p = track.locate(b); return { u: round.ridden(p.s), c: p.c, r: b.r }; }); if (others.length) met++;
    round.update(1 / 60, bot.input(round, others, 1 / 60), others); watch?.(round, round.events); round.events.length = 0;
  }
  cars.dispose(); return { round, seconds: pictures / 60, met: met / 60 };
}

describe("street of the chase", () => {
  it("is wide enough to get past everything, the whole way", () => { for (let s = STREET.from; s <= STREET.to; s++) { const [a, b] = track.edges(s); expect(b - a, `at ${s} m`).toBeGreaterThan(4.2); } });
  it("finds a place again", () => { for (const [s, c] of [[20, 0], [90, -4], [200, .5]]) { const p = track.locate(track.at(s, c)); expect(p.s).toBeCloseTo(s, 0); expect(p.c).toBeCloseTo(c, 0); } });
  it("has parked cars whose doors open into the street", () => { expect(track.doors.length).toBeGreaterThan(10); track.doors.forEach(d => expect(d.c).toBeLessThan(-5.5)); });
});
describe("rules", () => {
  it("are the same for everybody on the same day", () => { const a = new Round(track, seedOfDay(new Date(2027, 0, 4))), b = new Round(track, seedOfDay(new Date(2027, 0, 4))), c = new Round(track, seedOfDay(new Date(2027, 0, 5))); expect(a.lights).toEqual(b.lights); expect(a.hazards).toEqual(b.hazards); expect(a.hazards).not.toEqual(c.hazards); });
  it("end when the thread is used up, if one does nothing", () => { const r = new Round(track, 1); for (let i = 0; i < 60 * 90 && r.phase === "ride"; i++) r.update(1 / 60, still); expect(["lost", "turn"]).toContain(r.phase); });
  it("give the same jump at 30 and at 120 pictures a second", () => { const high = [30, 120].map(hz => { const r = new Round(track, 1); r.hazards = []; let top = 0; r.update(1 / hz, { ...still, hop: true }); for (let i = 0; i < hz; i++) { r.update(1 / hz, still); top = Math.max(top, r.y); } return top; }); expect(Math.abs(high[0] - high[1])).toBeLessThan(.1); expect(high[1]).toBeGreaterThan(.6); });
  it("let one jump over a gate, and cost thread when one rides into it", () => {
    const at = (hop: boolean) => { const r = new Round(track, 1), seen: string[] = []; r.cartons = []; r.lights = []; r.hazards = [{ kind: "gate", u: 30, c: 0, side: 1, car: -1, state: "wait", t: 0, y: 0, fall: 0, hit: false }]; while (r.u < 34) { r.update(1 / 60, { ...still, hop: hop && Math.abs(r.u - 28.2) < .1 }); seen.push(...r.events.map(e => e.type)); r.events.length = 0; } return { r, seen }; };
    expect(at(true).seen).toContain("jump"); expect(at(true).seen).not.toContain("hit"); expect(at(false).seen).toContain("hit"); expect(at(false).r.hits).toBe(1);
  });
  it("never let one ride through a car", () => { const r = new Round(track, 1); r.hazards = []; let close = 9; for (let i = 0; i < 60 * 11; i++) { const car = { u: 40, c: -.1, r: 1 }; r.update(1 / 60, still, [car]); close = Math.min(close, Math.hypot(r.u - car.u, r.c - car.c)); } expect(r.hits).toBe(1); expect(close).toBeGreaterThan(.8); expect(r.u).toBeGreaterThan(42); });
  it("count a row of lights and multiply by it", () => { const r = new Round(track, 1); r.chain = 25; expect(r.factor).toBe(3); r.chain = 999; expect(r.factor).toBe(5); });
});
describe("a robot rides whole rounds", () => {
  const days = Array.from({ length: 14 }, (_, i) => 20270104 + i);
  it("hazards warn first, and never too many at once", () => {
    for (const day of days.slice(0, 8)) ride(day, .9, (round, happened) => {
      const busy = round.hazards.filter(h => h.kind !== "gate" && (h.state === "warn" || h.state === "act")).length; expect(busy).toBeLessThanOrEqual(round.plan.together);
      for (const e of happened) if (e.type === "hit" && e.hazard && HAZARDS[e.hazard.kind].warn) expect(e.hazard.state).not.toBe("warn");
    });
  });
  it("good riders arrive, beginners get better from leg to leg, sleepers do not", () => {
    const many = (skill: number) => days.map(d => ride(d, skill)), share = (list: ReturnType<typeof many>) => list.filter(x => x.round.phase === "won").length / list.length, mean = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length, all = [.15, .5, .95].map(many);
    if (process.env.ZEIGEN) process.stderr.write(all.map((l, i) => `Können ${[.15, .5, .95][i]}: Ziel ${(share(l) * 100).toFixed(0)}% Etappe ${mean(l.map(x => x.round.leg + 1)).toFixed(1)} Zeit ${mean(l.map(x => x.seconds)).toFixed(0)} s Punkte ${mean(l.map(x => x.round.points)).toFixed(0)} (${Math.min(...l.map(x => x.round.points))}-${Math.max(...l.map(x => x.round.points))}) Stösse ${mean(l.map(x => x.round.hits)).toFixed(1)} Lichter ${mean(l.map(x => x.round.taken)).toFixed(0)} Sprünge ${mean(l.map(x => x.round.jumps)).toFixed(1)} knapp ${mean(l.map(x => x.round.nears)).toFixed(1)} Serie ${mean(l.map(x => x.round.best)).toFixed(0)} Faden ${mean(l.map(x => x.round.thread)).toFixed(0)} Autos ${mean(l.map(x => x.met)).toFixed(0)} s Sterne ${mean(l.map(x => x.round.stars)).toFixed(1)}`).join("\n") + "\n");
    const [weak, middle, strong] = all; expect(share(strong)).toBeGreaterThan(.9); expect(share(middle)).toBeGreaterThan(.35); expect(share(weak)).toBeLessThan(share(middle)); expect(mean(strong.map(x => x.round.points))).toBeGreaterThan(mean(middle.map(x => x.round.points)));
    strong.filter(x => x.round.phase === "won").forEach(x => { expect(x.seconds).toBeGreaterThan(110); expect(x.seconds).toBeLessThan(220); });
  }, 60_000);
  it("the first leg is easy: even a beginner gets to choose a present", () => { const reached = days.filter(d => ride(d, .15).round.leg > 0).length; expect(reached / days.length).toBeGreaterThan(.8); }, 30_000);
});
it("the legs get harder, and the numbers fit together", () => {
  LEGS.slice(1).forEach((leg, i) => { expect(leg.speed).toBeGreaterThan(LEGS[i].speed); expect(leg.gap).toBeLessThan(LEGS[i].gap); expect(leg.drain).toBeGreaterThan(LEGS[i].drain); expect(leg.cars).toBeGreaterThanOrEqual(LEGS[i].cars); });
  expect(STARS[1]).toBeLessThan(STARS[2]); expect(THREAD.hit * 3).toBeLessThan(THREAD.full);
});
