import * as THREE from "three";
import { Bot } from "@/lib/city/chase/bot";
import { Chase } from "@/lib/city/chase/chase";
import { chance } from "@/lib/city/chase/round";
/** Scenes for the reel about the game. A robot rides the real round of a real day; only the view is ours. */
export function shots(w, plan) {
  const cam = w.camera, soft = u => u * u * (3 - 2 * u), mix = (a, b, u) => a + (b - a) * u; let c, bot, shot, happened = [], time = 0, chosen = false, high = 0, turn = 0;
  const one = dt => { const r = c.round; if (r.phase === "choose" && !shot.nimmt) c.choose(r.offer[0]); const i = bot.input(r, c.others, dt); c.input.x = i.x; if (i.hop) c.input.hop = true; w.move(dt); return i; };
  const at = (right, up, ahead) => { const m = w.figure.group.position, s = Math.sin(turn), k = Math.cos(turn); return new THREE.Vector3(m.x - k * right + s * ahead, high + up, m.z + s * right + k * ahead); };
  const follow = k => { const m = w.figure.group.position, y = w.world.height(m.x, m.z); high += (y - high) * k; turn += Math.atan2(Math.sin(c.yaw - turn), Math.cos(c.yaw - turn)) * k; };
  const see = (eye, to, fov, roll = 0) => { cam.position.copy(eye); cam.fov = fov; cam.updateProjectionMatrix(); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(to); cam.updateMatrixWorld(); };
  /** The camera stands in the street at `ort` metres, `quer` metres aside, and lets the bicycle come closer. */
  const stand = u => { const p = c.place(shot.ort + mix(.5, 0, u), shot.quer), m = w.figure.group.position, y = w.world.height(p.x, p.z); see(new THREE.Vector3(p.x, y + shot.hoch, p.z), new THREE.Vector3(m.x, high + mix(1.3, shot.ziel ?? 1.3, u * u * u), m.z), mix(shot.weit ?? 52, (shot.weit ?? 52) + 4, u), mix(-.05, .02, u)); };
  const views = {
    stand,
    folge: u => see(at(mix(.35, .1, u), mix(1.75, 1.6, u), mix(-4.3, -3.9, u)), at(-.1, .95, 4), 54),
    nah: u => see(at(mix(1.75, 1.4, u), mix(.6, .8, u), mix(-3.9, -3.5, u)), at(-.2, 1.4, 2.2), 52),
    seite: u => see(at(mix(2.1, 1.5, u), mix(.35, .5, u), mix(2.9, 2.2, u)), at(mix(-.15, -.1, u), mix(1.85, 1.7, u), 0), 64, .04),
    vorne: u => see(at(mix(1.5, 1.05, soft(u)), mix(.7, .95, soft(u)), mix(3.0, 3.9, soft(u))), at(mix(.1, -.2, soft(u)), 1.45, 0), 62, mix(.03, 0, soft(u))),
  };
  return {
    begin(name) {
      shot = plan[name]; const skill = shot.koennen ?? .95; c = w.play(Chase, { seed: shot.tag, sound: null, onStep(_, list) { happened.push(...list); } }); bot = new Bot(skill, chance(shot.tag + 1));
      const r = c.round, pick = shot.nimmt, there = () => pick ? r.phase === "choose" && r.leg === shot.etappe : r.phase === "ride" && r.leg === shot.etappe && r.u >= shot.ab; shot = { ...shot, nimmt: null }; let n = 0;
      // the robot takes the first present, until the scene begins
      for (; !there() && n < 60 * 240; n++) { if (pick && r.phase === "choose") { c.choose(r.offer[0]); } one(1 / 60); if (r.phase === "won" || r.phase === "lost") break; }
      shot = { ...shot, nimmt: pick }; happened = []; follow(1); console.log(name, there() ? "found" : "NOT FOUND", r.phase, r.leg, r.u.toFixed(1), r.offer.join("+"), JSON.stringify([...r.hazards.filter(h => Math.abs(h.u - r.u - 8) < 12).map(h => [h.kind, +h.u.toFixed(1), +h.c.toFixed(1), h.side]), ...r.cartons.filter(h => Math.abs(h.u - r.u - 8) < 12).map(h => ["carton", +h.u.toFixed(1), +h.c.toFixed(1)]), ["rider", +r.c.toFixed(1)]]));
    },
    frame(i, u, dt, draw) {
      const r = c.round, slow = shot.tempo ?? 1; time = i * dt; happened = []; let input = { x: 0, hop: false };
      if (shot.nimmt && !chosen && time >= shot.nach) { chosen = true; c.choose(shot.nimmt); happened.push({ type: "picked" }); }
      for (let k = 0; k < 2; k++) { const now = one(dt / 2 * slow); input = { x: now.x, hop: input.hop || now.hop }; } follow(.25);
      if (shot.blick) views[shot.blick](u); if (draw) w.picture.draw(w.scene, cam);
      return { picture: draw ? w.canvas.toDataURL("image/jpeg", .96) : null, state: { x: +input.x.toFixed(3), hop: input.hop, thread: +r.thread.toFixed(2), full: r.full, points: r.points, factor: r.factor, chain: r.chain, taken: r.taken, leg: r.leg, u: +r.u.toFixed(2), c: +r.c.toFixed(2), y: +r.y.toFixed(2), speed: +r.speed.toFixed(2), phase: r.phase, offer: [...r.offer], events: happened.map(e => ({ type: e.type, by: e.by ?? e.hazard?.kind, points: e.points, chain: e.chain, hard: e.hard, saved: e.saved })) } };
    },
  };
}
