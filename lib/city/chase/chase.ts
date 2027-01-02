import * as THREE from "three";
import type { Bike } from "../bike";
import type { Cars, Parked } from "../cars";
import type { Crowd, Guest } from "../crowd";
import type { Figure } from "../figure";
import { angle } from "../lanes";
import type { Block } from "../props";
import type { Patches } from "../shade";
import { SUN, type Spot, type Way, type World } from "../world";
import { BALL, DOOR, GRAB, HAZARDS, STREET, WALKER, type Gift } from "./balance";
import { Debris, type Loose, type Pusher } from "./debris";
import { chance, Round, type Carton, type Happening, type Hazard, type Input, type Light, type Other } from "./round";
import { Pigeons, Show, type Warning } from "./show";
import type { Sound } from "./sound";
import { Track } from "./track";
/** What the walk lends to the chase. */
export type Stage = { world: World; way: Way; scene: THREE.Scene; camera: THREE.PerspectiveCamera; figure: Figure; bike: Bike; cars: Cars; crowd: Crowd; patches: Patches; friend: THREE.Group; blocks: readonly Block[]; parked: readonly Parked[]; calm: boolean; people(): number; tall(): number };
export type ChaseOptions = { seed: number; sound: Sound | null; onStep(round: Round, happened: readonly Happening[]): void };
const LIME: [number, number, number] = [.3, 2.4, 1.1], FIRE: [number, number, number] = [2.6, .95, .12], DUST: [number, number, number] = [.5, .36, .22], GOLD: [number, number, number] = [2.4, 1.7, .4];
const buzz = (pattern: number | number[]) => { if (typeof navigator !== "undefined") navigator.vibrate?.(pattern); };

/** Puts the rules on the street: moves the rider, the camera and everything that reacts. */
export class Chase {
  readonly round: Round; readonly input: Input = { x: 0, brake: false, hop: false }; readonly show: Show; readonly debris: Debris; private readonly pigeons: Pigeons; private readonly track: Track;
  /** While somebody reads the instructions. */ hold = false; private clock = 0; private shake = 0; private wobble = 0; private slow = 0; private punch = 0; private squash = 0; private yaw: number; private lean = 0; private heading: number; private light = 1; private readonly anchor = new THREE.Vector3(); private first = true;
  private readonly pulled = new Map<Light, number>(); private walkers: { h: Hazard; guest: Guest; stop: number }[] = []; private readonly others: Other[] = []; private readonly pushers: Pusher[] = []; private readonly warnings: Warning[] = []; private honked = 0; private readonly spot = new THREE.Vector3(); private readonly random: () => number; private readonly before: { x: number; z: number }[];
  constructor(private readonly stage: Stage, private readonly options: ChaseOptions) {
    const { world, way, blocks, parked, scene, cars } = stage; this.track = new Track(world, way, blocks.filter(b => !parked.some(p => Math.hypot(b.x - p.x, b.z - p.z) < 1.5)), parked); this.round = new Round(this.track, options.seed); this.random = chance(options.seed + 99);
    this.debris = new Debris(world); this.show = new Show(world, parked, 60, stage.calm); this.pigeons = new Pigeons(world); scene.add(this.show.group, this.pigeons.mesh); stage.bike.group.visible = true; this.before = cars.bodies.map(() => ({ x: 0, z: 0 })); this.heading = this.yaw = this.track.heading(STREET.from); this.dress(); this.step(0);
  }
  private get sound() { return this.options.sound; }
  private place(u: number, c: number) { return this.track.at(this.round.place(u), c); }
  /** Direction one rides in. */
  private ahead(u: number) { return this.track.heading(this.round.place(u)) + (this.round.out ? 0 : Math.PI); }

  /** Sets the street up for a new leg. Whatever has been knocked over stays where it is. */
  private dress() {
    const { round, debris, random: r } = this; debris.clear(); this.show.shut(); this.pulled.clear(); this.stage.cars.busy = round.plan.cars;
    for (const h of round.hazards) if (h.kind === "gate") { const p = this.place(h.u, h.c), turn = this.ahead(h.u); this.loose("gate", p, turn, 0, h); for (const s of [-1, 1]) { const q = this.place(h.u - 1.1, h.c + s * 1.15); this.loose("cone", q, r() * 6, 0, h); } }
    for (const b of round.cartons) { const turn = this.ahead(b.u); for (const [x, y] of [[-.5, 0], [0, 0], [.5, 0], [-.25, 1], [.25, 1], [0, 2]]) this.loose("carton", this.place(b.u + (r() - .5) * .08, b.c + x), turn + (r() - .5) * .35, y * .362, b, .92 + r() * .08); }
    const calm = [60, 150].map(u => u + r() * 30).filter(u => !round.hazards.some(h => Math.abs(h.u - u) < 5)); this.pigeons.land(calm.map(u => this.place(u, -2.4 + r())));
  }
  private loose(sort: Loose["sort"], p: Spot, turn: number, up: number, of: Hazard | Carton, scale = 1) { const b = this.debris.add(sort, p.x, p.z, up, turn, of, scale); b.tint = this.random(); b.sun = this.stage.world.sunny(p.x, b.p.y + .2, p.z) ? 1 : 0; }

  choose(gift: Gift) { this.round.choose(gift); }
  step(real: number) {
    this.slow = Math.max(0, this.slow - real); const dt = real * (this.slow > 0 ? .3 : 1), { round, stage, track } = this, { world, cars, crowd, patches, camera } = stage; this.clock += dt;
    const here = track.at(round.place(round.u), round.c), look = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; this.others.length = this.pushers.length = 0;
    cars.bodies.forEach((b, i) => { const was = this.before[i]; if (Math.hypot(b.x - here.x, b.z - here.z) < 46) { const vx = dt ? (b.x - was.x) / dt : 0, vz = dt ? (b.z - was.z) / dt : 0; if (Math.hypot(vx, vz) < 12) this.pushers.push({ x: b.x, z: b.z, vx, vz, r: 1, high: 1.3 }); if (Math.hypot(b.x - here.x, b.z - here.z) < 24) { const p = track.locate(b); this.others.push({ u: round.ridden(p.s), c: p.c, r: b.r }); } } was.x = b.x; was.z = b.z; });
    const leg = round.leg; if (dt && !this.hold) round.update(dt, this.input, this.others); this.input.hop = false; const happened = [...round.events]; round.events.length = 0; if (round.leg !== leg) this.dress(); this.ride(dt);
    for (const e of happened) { this.sound?.play(e); this.react(e); }
    this.people(dt); const me = this.stage.figure.group.position; patches.clear(); patches.add(me.x, world.height(me.x, me.z), me.z, this.heading, .3 * Math.max(.4, 1 - round.y * .5), .95); cars.update(dt, [{ x: me.x, z: me.z, r: .45 }, ...this.walkers.map(w => ({ ...w.guest, r: .4 }))], camera.position, look, patches); crowd.update(dt, stage.people(), { x: me.x, z: me.z, r: .45 }, camera.position, look, patches); patches.done();
    if (round.phase === "ride") this.pushers.push({ x: me.x, z: me.z, vx: Math.sin(this.heading) * round.speed, vz: Math.cos(this.heading) * round.speed, r: .3, high: round.y > .2 ? -1 : .9 });
    for (const b of dt ? this.debris.step(dt, this.pushers) : []) { if (b.sort !== "carton" && b.of && "kind" in b.of && b.sort === "gate") (b.of as Hazard).state = "done"; b.of = null; this.show.burst(b.p, DUST, 4, 1.4, .1); }
    if (this.pigeons.update(dt, me, this.heading)) this.show.burst({ x: me.x + look.x * 4, y: me.y + .4, z: me.z + look.z * 4 }, [.5, .5, .52], 5, 1.5, .05);
    this.warn(); this.draw(dt); this.view(dt); this.sound?.update(dt, round); this.options.onStep(round, happened);
  }

  private react(e: Happening) {
    const { round, show, stage } = this, me = stage.figure.group.position, at = { x: me.x, y: me.y + .8, z: me.z }, vx = Math.sin(this.heading) * round.speed, vz = Math.cos(this.heading) * round.speed;
    switch (e.type) {
      case "light": this.pulled.set(e.light, .01); show.burst({ x: me.x + vx * .07, y: me.y + e.light.y, z: me.z + vz * .07 }, LIME, 7, 2.2, .07, vx, vz); this.punch = Math.max(this.punch, .25); buzz(7); break;
      case "land": this.squash = 1; this.shake = Math.max(this.shake, .16); show.burst({ x: me.x, y: me.y + .05, z: me.z }, DUST, 8, 1.8, .11, vx * .5, vz * .5); buzz(12); break;
      case "jump": case "near": show.burst(at, GOLD, 14, 3, .07, vx, vz); this.punch = 1; buzz([10, 30, 10]); break;
      case "carton": this.burst(e.carton, 1); show.burst({ ...at, y: me.y + .5 }, DUST, 20, 3.2, .17, vx * .6, vz * .6); show.burst(at, LIME, 10, 3, .07, vx, vz); this.shake = Math.max(this.shake, .3); buzz([14, 20, 14]); break;
      case "hit":
        this.wobble = 1; this.shake = 1; this.slow = stage.calm ? 0 : .1; show.burst(at, e.saved ? LIME : FIRE, 26, 4, .1); buzz([45, 40, 70]);
        if (e.hazard) { if (e.by === "ball") this.release(e.hazard, 3.4); else this.burst(e.hazard, .9); } break;
      case "act": if (e.hazard.kind === "door") show.swing(e.hazard.car, 1.12); break;
      case "warn": if (e.hazard.kind === "door") show.swing(e.hazard.car, .13); if (e.hazard.kind === "walker") { const p = this.place(e.hazard.u, e.hazard.c); this.walkers.push({ h: e.hazard, guest: { ...p, turn: this.across(e.hazard), speed: 0 }, stop: 0 }); } break;
      case "goal": show.burst(at, LIME, 30, 4.5, .1, vx, vz); break;
      case "leg": this.slow = 0; break;
      case "won": for (let i = 0; i < 5; i++) show.burst({ x: me.x + vx * .2 * i, y: me.y + 1.5 + i * .3, z: me.z + vz * .2 * i }, i % 2 ? LIME : GOLD, 30, 5.5, .12); buzz([20, 40, 20, 40, 60]); break;
      case "lost": buzz([30, 60, 30]); break;
    }
  }
  private across(h: Hazard) { return this.track.heading(this.round.place(h.u)) + h.side * Math.PI / 2; }
  /** What belongs to this hazard or stack flies off in the direction one rides. */
  private burst(of: object, force: number) { const v = Math.max(4, this.round.speed / .5) * force, x = Math.sin(this.heading), z = Math.cos(this.heading), r = this.random; for (const b of this.debris.list) if (b.of === of) { b.of = null; const s = (r() - .5) * 4; this.debris.kick(b, x * v * (.5 + r() * .5) - z * s, 1.8 + r() * 2.6, z * v * (.5 + r() * .5) + x * s, 1.1 + r()); } }
  /** From here on the ball follows the laws of nature and no longer the rules. */
  private release(h: Hazard, up: number) { const p = this.place(h.u, h.c), b = this.debris.add("ball", p.x, p.z, h.y, this.random() * 6), turn = this.across(h); b.size = 1; b.sun = this.stage.world.sunny(p.x, b.p.y, p.z) ? 1 : 0; const v = h.hit ? 5 : 0; this.debris.kick(b, Math.sin(turn) * BALL.across + Math.sin(this.heading) * (v - BALL.towards), h.hit ? up : h.fall, Math.cos(turn) * BALL.across + Math.cos(this.heading) * (v - BALL.towards), 1.5); }

  private ride(dt: number) {
    const { round, stage, track } = this, { figure, bike, world } = stage, ease = (k: number) => dt ? 1 - Math.exp(-dt * k) : 1; let p: Spot, aim: number, bar = 0, speed = round.speed;
    if (round.phase === "turn") { // a half circle over the full width, always to the left
      const a = round.turn * Math.PI, s = round.out ? 1 : -1, from = round.out ? STREET.to : STREET.from, mid = (round.c + (round.out ? -4.6 : 0)) / 2, r = round.c - mid; p = track.at(from + s * Math.sin(a) * Math.abs(r), mid + Math.cos(a) * r); aim = track.heading(from) + (round.out ? 0 : Math.PI) + a; speed = Math.PI * Math.abs(r) / 1.7; bar = .35;
    } else { p = track.at(round.place(round.u), round.c); aim = this.ahead(round.u) - Math.atan2(round.aside, Math.max(3.5, round.speed)) * .85; }
    this.heading += angle(this.heading, aim) * ease(round.phase === "turn" ? 14 : 16); this.wobble = Math.max(0, this.wobble - dt / .9); this.squash = Math.max(0, this.squash - dt / .18); const shaky = Math.sin(this.clock * 21) * this.wobble * this.wobble;
    this.lean += ((round.phase === "turn" ? .22 : -round.aside * .075) + shaky * .3 + (speed < .4 && round.phase !== "ride" ? .07 : 0) - this.lean) * ease(12); const y = world.height(p.x, p.z), g = figure.group;
    g.position.set(p.x, y + round.y, p.z); g.rotation.set(round.y > 0 ? -.16 * Math.cos(Math.min(1, round.y / .7) * 1.2) : this.squash * .05, this.heading, -this.lean); g.scale.set(1, 1 - this.squash * .07, 1);
    // The low sun from ahead would bleach the jacket.
    this.light += ((world.sunny(p.x, y + 1, p.z) ? 1 : 0) - this.light) * ease(5); figure.cloth.color.setScalar(1 - .5 * this.light * Math.max(0, -(Math.sin(this.heading) * SUN[0] + Math.cos(this.heading) * SUN[2])));
    const seat = bike.update(dt, speed, bar - round.aside * .05 + shaky * .4, round.phase === "ride" && !this.input.brake && round.y <= 0); figure.update(dt, speed, 0, this.light, (world.height(p.x - SUN[0] * 8, p.z - SUN[2] * 8) - y) / 8, seat);
  }
  /** People who cross the street go on to the other side, also when one has long passed them. */
  private people(dt: number) {
    const { round, stage } = this, { crowd } = stage; this.walkers = this.walkers.filter(w => {
      const { h, guest } = w; if (h.hit && !w.stop) w.stop = 1.3; w.stop -= w.stop > .05 ? dt : 0; const goes = h.state !== "warn" && w.stop <= .05; guest.speed = goes ? WALKER.speed : 0; if (!goes) return true;
      guest.x += Math.sin(guest.turn) * WALKER.speed * dt; guest.z += Math.cos(guest.turn) * WALKER.speed * dt; const { c } = this.track.locate(guest); return Math.abs(c + 2.4) < 7 && stage.world.room(guest.x, guest.z) > .6 && Math.hypot(guest.x - stage.figure.group.position.x, guest.z - stage.figure.group.position.z) < 60;
    }); if (round.phase === "turn") this.walkers = []; crowd.guests.length = 0; crowd.guests.push(...this.walkers.map(w => w.guest));
  }
  /** Orange stripes on the ground show where it gets dangerous, before it does. */
  private warn() {
    const { round, warnings } = this; warnings.length = 0; if (round.phase !== "ride") return;
    for (const h of round.hazards) {
      if (h.state !== "warn" && h.state !== "act" || h.u < round.u - 1) continue; const turn = this.track.heading(round.place(h.u)), near = 1 - (h.u - round.u) / (HAZARDS[h.kind].ahead * 9);
      if (h.kind === "door") { const p = this.place(h.u, h.c + .1); warnings.push({ ...p, turn, wide: DOOR.out + .5, long: 2.6, near }); }
      if (h.kind === "walker") { const p = this.place(h.u, -2.3); warnings.push({ ...p, turn, wide: 6.4, long: 1.5, near }); }
      if (h.kind === "ball") { const p = this.place(h.u - (h.state === "warn" ? 1.2 : .5), h.state === "warn" ? h.c - h.side * 3.1 : h.c - h.side * 1.1); warnings.push({ ...p, turn: turn + h.side * .5 * (round.out ? -1 : 1), wide: h.state === "warn" ? 3.4 : 2.4, long: .9, near }); }
    }
    this.honked -= 1 / 60; for (let i = 1; i < this.others.length; i++) { const o = this.others[i], d = o.u - round.u; if (d < 2 || d > 22 || Math.abs(o.c - round.c) > 1.5 || i % 3 !== 1) continue; const p = this.place(o.u - 4.4, o.c); warnings.push({ ...p, turn: this.track.heading(round.place(o.u)), wide: 1.9, long: 4, near: 1 - d / 22 }); if (this.honked <= 0 && d < 15) { this.honked = 4; this.sound?.horn(); } }
  }
  private draw(dt: number) {
    const { round, stage, show, debris } = this, me = stage.figure.group.position, target = this.spot.set(me.x, me.y + .9, me.z), list: { light: Light; at: Spot; pulled: number }[] = [];
    for (const light of round.lights) { const since = this.pulled.get(light); if (light.taken) { if (since === undefined) continue; if (since >= 1) { this.pulled.delete(light); continue; } this.pulled.set(light, Math.min(1, since + dt * 7)); } else if (light.u < round.u - 4 || light.u > round.u + 75) continue; list.push({ light, at: this.place(light.u, light.c), pulled: since ?? (round.grab > GRAB.reach && Math.abs(light.u - round.u) < 1 ? .15 : 0) }); }
    const balls: Loose[] = []; for (const h of round.hazards) if (h.kind === "ball" && !h.hit) { if (h.state === "done") { if (h.t >= 0) { h.t = -1; if (h.u < round.u) this.release(h, 0); } continue; } if (h.state !== "warn" && h.state !== "act") continue; const p = this.place(h.u, h.c), y = h.state === "warn" ? Math.abs(Math.sin(h.t * 7)) * .5 : h.y; this.warnSpin.setFromAxisAngle(this.axis.set(Math.cos(this.across(h)), 0, -Math.sin(this.across(h))), h.c * -h.side / BALL.radius); balls.push({ sort: "ball", p: new THREE.Vector3(p.x, stage.world.height(p.x, p.z) + BALL.radius + y, p.z), q: this.warnSpin.clone(), v: this.axis, w: this.axis, half: [BALL.radius, BALL.radius, BALL.radius], rest: 0, awake: true, size: h.state === "warn" ? Math.min(1, h.t * 5) : 1, leaving: false, tint: 0, of: h, sun: 1 }); }
    show.update(dt, stage.camera.position, stage.tall(), balls.length ? [...debris.list, ...balls] : debris.list, list, target, this.warnings);
  }
  private readonly warnSpin = new THREE.Quaternion(); private readonly axis = new THREE.Vector3();

  private view(dt: number) {
    const { round, stage } = this, { camera, world, friend } = stage, me = stage.figure.group.position, ease = (k: number) => dt && !this.first ? 1 - Math.exp(-dt * k) : 1, tall = camera.aspect < 1, turns = round.phase === "turn", ends = round.phase === "won" || round.phase === "lost";
    const mid = turns ? me : this.track.at(round.place(round.u), round.c * .7 - .69), goal = turns ? this.heading : this.ahead(Math.min(round.u + 5, round.street.length)); this.yaw += angle(this.yaw, goal + (ends ? .5 : 0)) * ease(turns ? 3.4 : ends ? 1 : 5); const k = ease(turns ? 9 : 11); this.anchor.x += (mid.x - this.anchor.x) * k; this.anchor.z += (mid.z - this.anchor.z) * k; this.anchor.y += (world.height(mid.x, mid.z) + round.y * .35 - this.anchor.y) * ease(10); this.first = false;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), { anchor } = this; let back = (tall ? 6.2 : 5.1) + (ends ? .8 : 0); while (back > 1.5 && world.room(anchor.x - s * back, anchor.z - c * back) < .5) back -= .25;
    this.shake = Math.max(0, this.shake - dt * 2.4); this.punch = Math.max(0, this.punch - dt * 3.5); const force = stage.calm ? 0 : this.shake * this.shake * .22, j = (n: number) => Math.sin(this.clock * (31 + n * 7.3) + n) * force; camera.position.set(anchor.x - s * back + j(1), anchor.y + (tall ? 3.7 : 3) + j(2), anchor.z - c * back + j(3)); camera.lookAt(anchor.x + s * 9, anchor.y + (tall ? .1 : .55) + j(4) * .5, anchor.z + c * 9); camera.rotateZ(-round.aside * (stage.calm ? 0 : .006) + j(5) * .3);
    const wide = (tall ? 66 : 54) + (stage.calm ? 0 : Math.max(0, round.speed - 5) * 1.9 - this.punch * 1.4); if (Math.abs(wide - camera.fov) > .05) { camera.fov += (wide - camera.fov) * ease(5); camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    friend.rotation.y = Math.atan2(me.x - friend.position.x, me.z - friend.position.z); if (!stage.calm) friend.position.y = world.height(friend.position.x, friend.position.z) + .42 + Math.abs(Math.sin(this.clock * (round.phase === "won" ? 7 : 2.6))) * (round.phase === "won" ? .6 : .16);
  }
  /** Objects in the street, for the test that they do not grow. */
  count() { return { loose: this.debris.list.length, walkers: this.walkers.length, pulled: this.pulled.size }; }
  dispose() { const { stage } = this; stage.scene.remove(this.show.group, this.pigeons.mesh); this.show.dispose(); this.pigeons.dispose(); stage.crowd.guests.length = 0; stage.cars.busy = Infinity; stage.bike.group.visible = false; stage.figure.group.scale.set(1, 1, 1); stage.figure.cloth.color.setScalar(1); }
}
