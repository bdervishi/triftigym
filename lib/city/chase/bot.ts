import { GATE, type Gift } from "./balance";
import type { Input, Other, Round } from "./round";
/** A robot that rides real rounds for the tests. It only knows what one sees: lights, warnings and what moves. `skill` 0 to 1. */
export class Bot {
  private held = 0; private goal = 0; private think = 0; private readonly random: () => number;
  constructor(private readonly skill: number, random: () => number = Math.random) { this.random = random; }
  input(round: Round, others: readonly Other[], dt: number): Input {
    this.held -= dt; this.think -= dt; if (this.think <= 0) { this.think = .05 + (1 - this.skill) * .4; this.goal = this.aim(round, others); }
    const off = (this.goal - round.c) * (round.out ? 1 : -1); let hop = false;
    const gate = round.hazards.find(h => (h.kind === "gate" || h.kind === "ball" && h.state === "act") && h.state !== "done" && h.u > round.u && Math.abs(h.c - round.c) < GATE.wide / 2 + .2);
    if (gate && this.held <= 0) { const eta = (gate.u - round.u) / Math.max(1, round.speed + (gate.kind === "ball" ? 1.3 : 0)); if (eta < .36 + (1 - this.skill) * (this.random() - .5) * .9) { hop = this.random() < .35 + this.skill; this.held = .8; } }
    return { x: Math.max(-1, Math.min(1, off * 2.2)), brake: false, hop };
  }
  private aim(round: Round, others: readonly Other[]) {
    const [lo, hi] = round.street.edges(round.place(round.u + 4)), sight = 5 + 11 * this.skill; let best = -Infinity, at = round.c;
    for (let c = lo; c <= hi; c += .25) {
      let value = -Math.abs(c - round.c) * .5; for (const l of round.lights) if (!l.taken && l.u > round.u + 1 && l.u < round.u + 9 && Math.abs(l.c - c) < round.grab) value += 1.6;
      for (const h of round.hazards) { if (h.state !== "warn" && h.state !== "act" || h.u < round.u || h.u > round.u + sight) continue; const eta = (h.u - round.u) / Math.max(3, round.speed + (h.kind === "ball" ? 1.3 : 0)), then = h.kind === "walker" ? h.c - h.side * 1.5 * Math.max(0, eta - (h.state === "warn" ? 1 - h.t : 0)) : h.kind === "ball" ? h.c - h.side * 2.3 * Math.max(0, eta - (h.state === "warn" ? .9 - h.t : 0)) : h.c, wide = h.kind === "gate" ? .2 : h.kind === "door" ? 1.6 : 1.1; if (Math.abs(then - c) < wide) value -= 30; }
      for (const o of others) if (o.u > round.u - 2 && o.u < round.u + 16 && Math.abs(o.c - c) < o.r + .6) value -= 30;
      if (value > best) { best = value; at = c; }
    }
    return at + (this.random() - .5) * (1 - this.skill) * 2.4;
  }
  choose(offer: Gift[]) { return offer[Math.floor(this.random() * offer.length)]; }
}
