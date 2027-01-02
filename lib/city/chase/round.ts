import { BALL, CHAIN, DOOR, GATE, GIFT, GIFTS, GRAB, HAZARDS, LEGS, POINTS, RIDER, SAFE, STARS, STREET, THREAD, WALKER, type Gift, type Kind, type Leg } from "./balance";
/** The rules of the chase, without any drawing: the same seed and the same hands give the same round. */
export type Input = { /** -1 left to 1 right. */ x: number; brake: boolean; hop: boolean };
export type Phase = "ride" | "turn" | "choose" | "won" | "lost";
/** `u` is the way ridden on this leg, `c` the place across the street, seen towards the square. */
export type Light = { u: number; c: number; y: number; taken: boolean };
export type Hazard = { kind: Kind; u: number; c: number; /** From which kerb it comes: 1 right, -1 left, seen towards the square. */ side: 1 | -1; car: number; state: "wait" | "warn" | "act" | "done"; /** Seconds in this state. */ t: number; y: number; fall: number; hit: boolean };
export type Carton = { u: number; c: number; gone: boolean };
export type Other = { u: number; c: number; r: number };
export type Happening =
  | { type: "light"; light: Light; chain: number; points: number } | { type: "hop" } | { type: "land"; hard: number } | { type: "hit"; by: Kind | "car"; hazard: Hazard | null; saved: boolean } | { type: "near"; points: number } | { type: "jump"; points: number }
  | { type: "carton"; carton: Carton; points: number } | { type: "warn"; hazard: Hazard } | { type: "act"; hazard: Hazard } | { type: "chain"; lost: number } | { type: "leg"; number: number } | { type: "goal"; clean: boolean } | { type: "choose" } | { type: "won" } | { type: "lost" };
type Street = { length: number; doors: { s: number; c: number; car: number }[]; edges(s: number): [number, number] };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ATTACK: Kind[] = ["door", "walker", "ball"];
export const chance = (seed: number) => { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
/** Everybody gets the same street on the same day. */
export const seedOfDay = (day: Date) => day.getFullYear() * 10_000 + (day.getMonth() + 1) * 100 + day.getDate();

export class Round {
  phase: Phase = "ride"; leg = 0; u = 0; c = 0; y = 0; speed = 0; /** Speed to the side, positive to the right of the rider. */ aside = 0; time = 0;
  thread = THREAD.full; points = 0; chain = 0; best = 0; hits = 0; taken = 0; jumps = 0; nears = 0; safe = 0; helmet = 0; readonly gifts: Gift[] = []; offer: Gift[] = [];
  lights: Light[] = []; hazards: Hazard[] = []; cartons: Carton[] = []; readonly events: Happening[] = []; /** How far the turn at the end of the street is, 0 to 1. */ turn = 0;
  private fall = 0; private wish = 0; private rest = 0; private clean = true; private readonly random: () => number; private next = 0;
  constructor(readonly street: Street, seed: number) { this.random = chance(seed); this.build(); }

  get plan(): Leg { return LEGS[this.leg]; }
  /** Towards the square on the first, third and fifth leg. */
  get out() { return this.leg % 2 === 0; }
  get full() { return THREAD.full + (this.has("spool") ? GIFT.spool : 0); }
  get factor() { return Math.min(CHAIN.most, 1 + Math.floor(this.chain / CHAIN.step)); }
  get stars() { return this.phase === "won" ? STARS.filter(s => this.points >= s).length : 0; }
  get grab() { return this.has("magnet") ? GIFT.magnet : GRAB.reach; }
  has(gift: Gift) { return this.gifts.includes(gift); }
  /** Place on the street, for `u` metres on this leg. */
  place(u: number) { return this.out ? STREET.from + u : STREET.to - u; }
  ridden(s: number) { return this.out ? s - STREET.from : STREET.to - s; }
  /** Where one rides at the start of a leg: always on the right-hand side. */
  get line() { return this.out ? 0 : -4.6; }

  /** Lays out one leg: first the hazards, evenly spread, then lights that lead past or over them, then cartons. */
  private build() {
    const { random: r, plan, street } = this, step = plan.gap * plan.speed, kinds = Object.entries(plan.kinds) as [Kind, number][], sum = kinds.reduce((a, [, n]) => a + n, 0), end = street.length - STREET.last; this.hazards = []; this.lights = []; this.cartons = []; this.next = 0;
    const pick = (): Kind => { let n = r() * sum; for (const [k, w] of kinds) if ((n -= w) < 0) return k; return kinds[0][0]; }; let same = 0, last: Kind | null = null;
    for (let u = STREET.first; u < end; u += step * (.85 + r() * .3)) {
      let kind = pick(); if (kind === last && ++same > 1 && kinds.length > 1) kind = kinds.find(([k]) => k !== last)![0]; if (kind !== last) same = 0;
      const [a, b] = street.edges(this.place(u)), side = r() < .5 ? 1 : -1, one: Hazard = { kind, u, c: 0, side, car: -1, state: "wait", t: 0, y: 0, fall: 0, hit: false };
      if (kind === "door") { // only where a car is parked, and it has to be the next one
        const door = street.doors.map(d => ({ ...d, u: this.ridden(d.s) })).filter(d => Math.abs(d.u - u) < step * .45 && !this.hazards.some(h => Math.abs(h.u - d.u) < step * .55)).sort((p, q) => Math.abs(p.u - u) - Math.abs(q.u - u))[0];
        if (door) Object.assign(one, { u: door.u, c: door.c + .9, side: -1, car: door.car }); else one.kind = "gate";
      }
      if (one.kind === "gate") one.c = clamp(r() < .6 ? this.line + (this.out ? -1 : 1) * r() * 1.6 : a + 1 + r() * (b - a - 2), a + .7, b - .5);
      // nobody walks or rolls through a parked car
      if (street.doors.some(d => Math.abs(this.ridden(d.s) - u) < 3.4)) one.side = 1;
      if (one.kind === "walker") { one.c = one.side > 0 ? b + 1.5 : a - 1.7; }
      if (one.kind === "ball") one.c = one.side > 0 ? b + 2 : a - 2;
      last = one.kind; this.hazards.push(one);
    }
    this.hazards.sort((p, q) => p.u - q.u);
    let from = 12, c = this.line;
    for (const stop of [...this.hazards.map(h => h.u), end + 6]) {
      const jump = this.hazards.find(h => h.u === stop && h.kind === "gate"), till = stop - (jump ? 3.4 : 4), mid = this.place((from + till) / 2), [a, b] = street.edges(mid), goal = jump && r() < .7 ? jump.c : clamp(a + .5 + r() * (b - a - .8), a + .4, b - .3), n = Math.floor((till - from) / 2.1), sway = r() < .35 ? 1.1 : 0;
      for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 1, u = from + t * (till - from), [lo, hi] = street.edges(this.place(u)); this.lights.push({ u, c: clamp(c + (goal - c) * t * t * (3 - 2 * t) + Math.sin(t * Math.PI * 2) * sway, lo + .15, hi), y: .75, taken: false }); }
      if (jump && goal === jump.c) for (const d of [-1.3, 0, 1.3]) this.lights.push({ u: stop + d, c: goal, y: d ? 1.75 : 1.95, taken: false }); c = goal; from = stop + 4.2;
    }
    for (let i = 0; i < plan.boxes; i++) for (let k = 0; k < 12; k++) { const u = 22 + r() * (end - 24), [a, b] = street.edges(this.place(u)), at = a + .8 + r() * (b - a - 1.5); if (this.hazards.some(h => Math.abs(h.u - u) < 6) || this.cartons.some(x => Math.abs(x.u - u) < 18) || this.lights.some(l => Math.abs(l.u - u) < 1 && Math.abs(l.c - at) < 1)) continue; this.cartons.push({ u, c: at, gone: false }); break; }
    this.cartons.sort((p, q) => p.u - q.u);
  }

  update(dt: number, input: Input, others: readonly Other[] = []) {
    this.time += dt; if (this.phase === "turn") return this.around(dt); if (this.phase !== "ride") { this.speed = Math.max(0, this.speed - 5 * dt); if (this.phase === "won" || this.phase === "lost") this.u += this.speed * dt; this.drop(dt); return; }
    const { plan } = this, flow = 1 + RIDER.flow * (this.factor - 1) / (CHAIN.most - 1), wanted = plan.speed * flow * (input.brake ? RIDER.brake : 1), before = this.u;
    this.speed += clamp(wanted - this.speed, -RIDER.slow * (input.brake ? 1.6 : 1) * dt, RIDER.start * (this.speed < 3 ? 2.2 : 1) * dt); this.u += this.speed * dt; this.safe = Math.max(0, this.safe - dt);
    const grounded = this.y <= 0; this.aside += (clamp(input.x, -1, 1) * RIDER.aside * Math.min(1, this.speed / 3) - this.aside) * (1 - Math.exp(-dt * RIDER.grip * (grounded ? 1 : RIDER.air)));
    const [lo, hi] = this.street.edges(this.place(this.u)); this.c += this.aside * (this.out ? 1 : -1) * dt; if (this.c < lo || this.c > hi) { this.c += clamp(clamp(this.c, lo, hi) - this.c, -8 * dt, 8 * dt); this.aside *= .6; }
    if (input.hop) this.wish = RIDER.early; else this.wish -= dt; if (this.wish > 0 && grounded) { this.wish = 0; this.fall = RIDER.hop * (this.has("springs") ? GIFT.springs : 1); this.y = .001; this.events.push({ type: "hop" }); } this.drop(dt);
    this.thread -= plan.drain * (this.has("thrift") ? GIFT.thrift : 1) * dt; this.rest += dt; if (this.chain && this.rest > CHAIN.rest) this.snap();

    for (const l of this.lights) if (!l.taken && l.u < this.u + GRAB.along + (this.grab > GRAB.reach ? .8 : 0) && l.u > before - GRAB.along && Math.abs(l.c - this.c) < this.grab && Math.abs(l.y - this.y - .75) < GRAB.high) this.take(l);
    for (const b of this.cartons) if (!b.gone && b.u > before - .5 && b.u < this.u + .6 && Math.abs(b.c - this.c) < .85 && this.y < .7) { b.gone = true; this.score(POINTS.carton * 6); this.thread = Math.min(this.full, this.thread + THREAD.light * 2); this.events.push({ type: "carton", carton: b, points: POINTS.carton * 6 * this.factor }); }
    this.threats(dt, before); this.traffic(dt, others);
    if (this.thread <= 0) { this.thread = 0; this.phase = "lost"; this.events.push({ type: "lost" }); } else if (this.u >= this.street.length) this.goal();
  }
  private drop(dt: number) { if (this.y <= 0) return; this.fall -= RIDER.fall * dt; this.y += this.fall * dt; if (this.y <= 0) { this.y = 0; this.events.push({ type: "land", hard: -this.fall }); this.fall = 0; } }
  private score(n: number) { this.points += n * this.factor; return n * this.factor; }
  private take(l: Light) { l.taken = true; this.taken++; this.chain++; this.best = Math.max(this.best, this.chain); this.rest = 0; this.thread = Math.min(this.full, this.thread + THREAD.light); this.events.push({ type: "light", light: l, chain: this.chain, points: this.score(l.y > 1 ? POINTS.high : POINTS.light) }); }
  private snap() { if (this.chain >= CHAIN.step) this.events.push({ type: "chain", lost: this.chain }); this.chain = 0; }

  /** Hazards warn, act and are over. Only a few may threaten at once; whoever finds no gap stays quiet. */
  private threats(dt: number, before: number) {
    const busy = () => this.hazards.reduce((n, h) => n + (ATTACK.includes(h.kind) && (h.state === "warn" || h.state === "act") ? 1 : 0), 0);
    for (const h of this.hazards) {
      if (h.state === "done") continue; const rule = HAZARDS[h.kind], eta = (h.u - this.u) / Math.max(3, this.speed); h.t += dt;
      if (h.state === "wait") { if (eta > rule.ahead) continue; if (h.kind !== "gate" && (eta < rule.ahead * .6 || busy() >= this.plan.together)) { if (h.u < this.u) h.state = "done"; continue; } h.state = rule.warn ? "warn" : "act"; h.t = 0; this.events.push({ type: rule.warn ? "warn" : "act", hazard: h }); }
      if (h.state === "warn" && h.t >= rule.warn) { h.state = "act"; h.t = 0; this.events.push({ type: "act", hazard: h }); }
      if (h.state === "act") { if (h.kind === "walker" && !h.hit) h.c -= h.side * WALKER.speed * dt; if (h.kind === "ball" && !h.hit) { h.c -= h.side * BALL.across * dt; h.u -= BALL.towards * dt; h.fall -= 9.8 * dt; h.y += h.fall * dt; if (h.y <= 0) { h.y = 0; h.fall = BALL.bounce; } } }
      const passed = h.u < this.u, [wide, long] = h.kind === "gate" ? [GATE.wide / 2 + .12, .35] : h.kind === "door" ? [RIDER.body * .8 + DOOR.out * clamp(h.t / DOOR.opens, 0, 1) - .05, .55] : h.kind === "walker" ? [WALKER.body + RIDER.body, .7] : [BALL.radius + RIDER.body * .8, .75], off = Math.abs(h.c - this.c);
      if (h.state === "act" && !h.hit && h.u > before - long && h.u < this.u + long && off < wide) {
        const over = h.kind === "gate" ? this.y > GATE.clear : h.kind === "ball" ? this.y > h.y + BALL.radius * 1.25 : false;
        if (!over && !this.safe) { h.hit = true; this.bump(h.kind, h); if (h.kind !== "walker" && h.kind !== "door") h.state = "done"; continue; }
      }
      if (passed && this.u - h.u > long) {
        if (!h.hit && h.state === "act" && !this.safe) { if (off < wide && (h.kind === "gate" || h.kind === "ball")) { this.jumps++; this.events.push({ type: "jump", points: this.score(POINTS.jump * (this.has("springs") ? 2 : 1)) }); } else if (off < wide + rule.near && h.kind !== "gate") { this.nears++; this.events.push({ type: "near", points: this.score(POINTS.near) }); } }
        h.state = "done";
      }
    }
  }
  /** Other cars. One never ends up inside one: whoever touches it is pushed out. */
  private traffic(dt: number, others: readonly Other[]) {
    for (const o of others) { const du = this.u - o.u, dc = this.c - o.c, min = o.r + RIDER.body, d = Math.hypot(du, dc); if (d >= min || this.y > 1.3) continue; if (!this.safe) this.bump("car", null); const k = (min - d) / (d || 1); this.u += du * k * .5; this.c += dc * k + Math.sign(dc || 1) * RIDER.past * dt; }
  }
  private bump(by: Kind | "car", hazard: Hazard | null) {
    const saved = this.helmet > 0; if (saved) this.helmet--; else { this.thread -= THREAD.hit; this.clean = false; this.hits++; this.snap(); this.chain = 0; }
    this.safe = SAFE.after; this.speed *= saved ? .8 : SAFE.keeps; this.events.push({ type: "hit", by, hazard, saved });
  }

  private goal() {
    this.u = this.street.length; this.events.push({ type: "goal", clean: this.clean }); if (this.clean) this.points += POINTS.clean; this.hazards.forEach(h => { h.state = "done"; });
    if (this.leg === LEGS.length - 1) { this.points += POINTS.arrive + Math.round(this.thread) * POINTS.thread; this.phase = "won"; this.events.push({ type: "won" }); return; }
    this.phase = "turn"; this.turn = 0; this.aside = 0;
  }
  /** Rides a half circle to the other side of the street and stops there to choose. */
  private around(dt: number) {
    this.drop(dt); this.turn = Math.min(1, this.turn + dt / 1.7); if (this.turn < 1) return; this.thread = Math.min(this.full, this.thread + THREAD.leg); this.leg++; this.u = 0; this.c = this.line; this.speed = 0; this.turn = 0; this.build();
    const left = (Object.keys(GIFTS) as Gift[]).filter(g => !this.gifts.includes(g)), a = left.splice(Math.floor(this.random() * left.length), 1)[0], b = left[Math.floor(this.random() * left.length)]; this.offer = [a, b].filter(Boolean); this.phase = "choose"; this.events.push({ type: "choose" });
  }
  choose(gift: Gift) {
    if (this.phase !== "choose" || !this.offer.includes(gift)) return; this.gifts.push(gift); this.offer = []; if (gift === "spool") this.thread = this.full; if (gift === "helmet") this.helmet = GIFT.helmet; this.clean = true; this.rest = 0; this.phase = "ride"; this.events.push({ type: "leg", number: this.leg });
  }
}
