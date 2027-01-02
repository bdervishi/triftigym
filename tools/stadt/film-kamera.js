import * as THREE from "three";
import { Bot } from "@/lib/city/chase/bot";
import { Chase } from "@/lib/city/chase/chase";
import { chance } from "@/lib/city/chase/round";
/** Camera work for the film. The street moves by itself as on the page; only the view is ours. */
export function shots(w) {
  const canvas = w.canvas, cam = w.camera, soft = u => u * u * (3 - 2 * u), mix = (a, b, u) => a + (b - a) * u; let look = null, still = null;
  const own = w.view.bind(w); w.view = (dt, y) => { own(dt, y); if (!look) return; const { eye, at, fov, roll = 0 } = look(y); cam.position.copy(eye); cam.fov = fov; cam.updateProjectionMatrix(); cam.up.set(Math.sin(roll), Math.cos(roll), 0); cam.lookAt(at); cam.updateMatrixWorld(); w.looking = Math.atan2(at.x - eye.x, at.z - eye.z); };
  /** A point seen from the person: right, up, ahead. */
  const from = (right, up, ahead, y) => { const s = Math.sin(turn), c = Math.cos(turn); return new THREE.Vector3(w.place.x - c * right + s * ahead, y + up, w.place.z + s * right + c * ahead); };
  let turn = 0, u = 0, high = null; const steady = dt => { const d = Math.atan2(Math.sin(w.heading - turn), Math.cos(w.heading - turn)); turn += d * Math.min(1, dt * 2); const y = w.world.height(w.place.x, w.place.z); high = high === null ? y : high + (y - high) * Math.min(1, dt * 5); };
  const run = (metres, seconds, bike) => { w.jump(metres); turn = w.heading; if (bike) { const s = w.rack.stands[0]; Object.assign(s, { x: w.place.x, z: w.place.z, turn: w.heading }); w.taken = 0; w.bike.group.visible = true; w.rack.place(0, w.place); w.speed = 4.5; w.wide = 1; } w.lead(true); for (let t = 0; t < seconds; t += 1 / 30) { w.clock += 1 / 30; w.move(1 / 30); steady(1 / 30); } };
  const plan = {
    // close to the wet road: the walker gets smaller, the sun stands at the end of the street
    strasse() { run(20, 2); look = () => ({ eye: from(mix(-.5, -.75, u), mix(.24, 1.0, soft(u)), mix(-3.2, -4.6, soft(u)), high), at: from(mix(.35, -.1, u), mix(2.3, 2.5, u), 6, high), fov: 58 }); },
    // exactly what one sees on the phone
    laufen() { run(46, 3); },
    velo() { run(98, 2.5, true); look = () => ({ eye: from(mix(-3.5, -2.0, soft(u)), mix(.7, 1.2, u), mix(1.3, -3.6, soft(u)), high), at: from(.1, mix(1.25, 1.45, u), mix(-.1, .9, soft(u)), high), fov: 60, roll: .02 }); },
    // along the front to the open door
    studio() { run(69, 1.5); const s = w.studios[0].door, foot = w.world.height(s.x, s.z), at = (along, away, up) => new THREE.Vector3(s.x + .676 * along - .737 * away, foot + up, s.z + .737 * along + .676 * away); look = () => { const k = soft(u); return { eye: at(mix(8.2, .3, k), mix(3.0, 1.0, k), mix(1.5, 1.62, k)), at: at(mix(-1.6, .1, k), mix(-.6, -5, k), mix(2.5, 1.7, k)), fov: mix(58, 64, k) }; }; },
    // the camera stands on the square and moves up slowly
    platz() { run(w.way.length - 8.6, 1.2); const a = w.way.at(w.way.length - 1), b = w.way.at(w.way.length), f = w.friend.position, dx = b.x - a.x, dz = b.z - a.z, foot = w.world.height(f.x, f.z), at = (ahead, right, up) => new THREE.Vector3(f.x + dx * ahead - dz * right, foot + up, f.z + dz * ahead + dx * right); look = () => { const k = soft(u); return { eye: at(mix(-10, -7.6, k), mix(.3, .1, k), mix(1.9, 1.5, k)), at: at(3, mix(-.7, -.6, k), mix(2.7, 2.5, k)), fov: 60 }; }; },
    // start page and link preview: street, thread and studio in one picture
    breit() { run(64, 1.6); look = () => ({ eye: from(-1.5, 1.7, -4.4, high), at: from(1.4, 1.75, 6, high), fov: 46 }); },
    // start page: the jump over the first barrier of the game
    sprung() {
      const c = w.play(Chase, { seed: 20270106, sound: null, onStep() {} }), bot = new Bot(.95, chance(20270107)), r = c.round, over = () => r.y > .5 && r.hazards.some(h => h.kind === "gate" && Math.abs(h.u - r.u) < 1.3);
      while (!over()) { const i = bot.input(r, c.others, 1 / 60); c.input.x = i.x; if (i.hop) c.input.hop = true; w.move(1 / 60); }
      const m = w.figure.group.position, h = c.heading, y = w.world.height(m.x, m.z), at = (right, up, ahead) => new THREE.Vector3(m.x - Math.cos(h) * right + Math.sin(h) * ahead, y + up, m.z + Math.sin(h) * right + Math.cos(h) * ahead); c.hold = true;
      still = () => { cam.position.copy(at(-1.7, .8, -3.5)); cam.fov = 54; cam.updateProjectionMatrix(); cam.lookAt(at(-1.45, 1.3, 3)); cam.updateMatrixWorld(); };
    },
  };
  return {
    begin(name) { plan[name](); w.move(0); },
    frame(i, part, dt, draw) { u = part; w.clock += dt; steady(dt); w.move(still ? 0 : dt); if (!draw) return null; still?.(); w.picture.draw(w.scene, cam); return canvas.toDataURL("image/jpeg", .96); },
  };
}
