import * as THREE from "three";
import type { Loop } from "./lanes";
import { patch, swap } from "./materials";
import type { Folk, Street } from "./pack";
import { Rig, strideLength } from "./rig";
import { flatShadow, type Patches } from "./shade";
import { SUN, type Spot, type World } from "./world";
const FRAMES = 48, NEAR = 15, SHADES = 58, FAR = 84;
const JACKET = [0x2b3140, 0x6b2f22, 0x8a7a5c, 0x1c1e21, 0x7d2f3a, 0x4c5a48, 0xa8a196, 0x2f4d63, 0xb08a3c, 0x54433a], LEGS = [0x1b2230, 0x121315, 0x3a3f49, 0x54493b, 0x24303f], SHOES = [0xd8d6cf, 0x17181a, 0x5a3b28], SKINS = [0xc79a7c, 0x8d5b3f, 0xe0b596, 0x5c3a29, 0xb07d5a], HAIRS = [0x241a14, 0x4a3324, 0x12100f, 0x8a6a42, 0x77706a, 0x6b3a22], BAGS = [0x20262b, 0x4a5a3a, 0x7a3b22, 0x2a3f5c], SCARF = [0x8f2f25, 0xc9b28a, 0x35608a, 0xc48a2a, 0x3c3f42];
const chance = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647;
type Person = { style: number; loop: Loop; way: 1 | -1; at: number; pace: number; speed: number; side: number; phase: number; stand: number; shown: number; tall: number; sun: number; rise: number; x: number; z: number; turn: number; guest?: boolean };
/** Somebody whose steps the game decides, for example across the street. */
export type Guest = { x: number; z: number; turn: number; speed: number };

/** All frames of one step, and standing still in the last row, as bone matrices in a picture. */
export function stepsOf(data: Street["walker"]) {
  const rig = new Rig(data), root = new THREE.Group(), n = rig.bones.length, out = new Float32Array(n * 3 * (FRAMES + 1) * 4), m = new THREE.Matrix4(); root.add(rig.bones[0]); root.updateMatrixWorld(true); const back = rig.bones.map(b => b.matrixWorld.clone().invert());
  for (let f = 0; f <= FRAMES; f++) { rig.walk(f / FRAMES, f < FRAMES ? 1 : 0, 0); rig.bones[6].rotation.z = -.05; root.updateMatrixWorld(true); rig.bones.forEach((b, i) => { m.multiplyMatrices(b.matrixWorld, back[i]); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[((f * n + i) * 3 + r) * 4 + c] = m.elements[c * 4 + r]; }); }
  const t = new THREE.DataTexture(out, n * 3, FRAMES + 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}
/** `who`: number of the person, phase of the step, how much it stands, how much of it is shown. */
const HEAD = /* glsl */`
uniform highp sampler2D bones; attribute vec4 bone, weight, who; mat4x3 at4(int b, int f) { vec4 x = texelFetch(bones, ivec2(b * 3, f), 0), y = texelFetch(bones, ivec2(b * 3 + 1, f), 0), z = texelFetch(bones, ivec2(b * 3 + 2, f), 0); return mat4x3(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z, x.w, y.w, z.w); }
mat4x3 pose(int f) { mat4x3 m = at4(int(bone.x + .5), f) * weight.x; if (weight.y > 0.) m += at4(int(bone.y + .5), f) * weight.y; if (weight.z > 0.) m += at4(int(bone.z + .5), f) * weight.z; if (weight.w > 0.) m += at4(int(bone.w + .5), f) * weight.w; return m; }
mat4x3 body() { mat4x3 m = pose(int(fract(who.y) * ${FRAMES}.) % ${FRAMES}); if (who.z > .01) { mat4x3 s = pose(${FRAMES}); m = m * (1. - who.z) + s * who.z; } return m; }`;

/** Passers-by. They walk around their blocks, step aside for you and for each other, and are always near where you are. */
export class Crowd {
  readonly group = new THREE.Group(); readonly people: Person[] = []; readonly bodies: { x: number; z: number; r: number }[] = [];
  /** Taken from the end of the list of people. */
  readonly guests: Guest[] = [];
  /** Three shapes for close by, the same three for far away, and three for the shadows. */
  private readonly meshes: { mesh: THREE.InstancedMesh; who: THREE.InstancedBufferAttribute; lit: THREE.InstancedBufferAttribute }[]; private readonly trash: { dispose(): void }[] = []; private readonly dummy = new THREE.Object3D(); private readonly random = chance(77); private tick = 0;
  constructor(private readonly world: World, street: Pick<Street, "folk" | "walker">, private readonly loops: Loop[], most: number, start: Spot) {
    const bones = stepsOf(street.walker), r = this.random, tones = new Uint8Array(most * 8 * 4), one = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
    for (let i = 0; i < most; i++) { this.people.push({ style: i % 3, loop: loops[0], way: 1, at: 0, pace: 1.05 + r() * .5, speed: 1.2, side: 0, phase: r(), stand: 0, shown: 1, tall: .92 + r() * .13, sun: 1, rise: 0, x: 0, z: 0, turn: 0 }); this.bodies.push({ x: 0, z: 0, r: .3 }); const jacket = one(JACKET); [jacket, one(LEGS), one(SHOES), 0x8a8a86, one(SKINS), one(BAGS), one(SCARF), one(HAIRS)].forEach((c, k) => tones.set([c >> 16, c >> 8 & 255, c & 255, 255], (i * 8 + k) * 4)); }
    const palette = new THREE.DataTexture(tones, 8, most, THREE.RGBAFormat); palette.colorSpace = THREE.SRGBColorSpace; palette.needsUpdate = true; this.trash.push(bones, palette);
    const [cloth, coat] = [.945, .588].map(hem => patch(new THREE.MeshStandardMaterial({ roughness: .85 }), "crowd", { bones: { value: bones }, palette: { value: palette }, hem: { value: hem } }, shader => {
      shader.vertexShader = swap(shader.vertexShader, [["#include <common>", `#include <common>\n${HEAD}\nuniform sampler2D palette; attribute float kind; varying vec3 vTone, vRest; flat varying vec3 vTop, vLegs; varying float vShown, vSkin, vTrunk;`], ["#include <beginnormal_vertex>", "mat4x3 bm = body(); vec3 objectNormal = mat3(bm) * normal;"], ["#include <begin_vertex>", "vec3 transformed = bm * vec4(position, 1.); vRest = position; vShown = who.w; vSkin = step(3.5, kind) * step(kind, 4.5); int one = int(who.x + .5); vTone = texelFetch(palette, ivec2(int(kind + .5), one), 0).rgb; vTop = texelFetch(palette, ivec2(0, one), 0).rgb; vLegs = texelFetch(palette, ivec2(1, one), 0).rgb; vTrunk = step(kind, 1.5) * step(abs(position.x), .185);"]]);
      shader.fragmentShader = swap(shader.fragmentShader, [["#include <common>", "#include <common>\nvarying vec3 vTone, vRest; flat varying vec3 vTop, vLegs; varying float vShown, vSkin, vTrunk; uniform float hem; float spot(vec2 c, vec2 r) { return smoothstep(1.25, .8, length((vec2(abs(vRest.x), vRest.y) - c) / r)); }"], ["#include <map_fragment>", `if (vShown < .99 && fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711, .00584)))) > vShown) discard;
diffuseColor.rgb = vTrunk > .5 ? mix(vLegs, vTop, smoothstep(-.004, .004, vRest.y - hem)) : vTone; if (vSkin > .5 && vRest.y > 1.52 && vRest.z > .05) { float eye = spot(vec2(.031, 1.640), vec2(.012, .0075)), brow = spot(vec2(.032, 1.660), vec2(.019, .0045)), mouth = spot(vec2(0., 1.577), vec2(.024, .0055)); diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(.35, .10, .09), mouth * .75), vec3(.018, .014, .012), max(eye, brow * .7)); }
else if (vRest.z > .06 && vRest.y > .95 && vRest.y < 1.42) diffuseColor.rgb *= 1. - .5 * smoothstep(.006, .002, abs(vRest.x));`]]);
    }));
    const dark = flatShadow({ key: "crowd", head: HEAD, body: "transformed = body() * vec4(position, 1.);", uniforms: { bones: { value: bones } } }); this.trash.push(cloth, coat, dark);
    this.meshes = [0, 1, 2, 3, 4, 5, 3, 4, 5].map((f, i) => this.mesh(street.folk[f], i > 5 ? dark : i % 3 === 1 ? coat : cloth, i > 5, this.people.filter(p => p.style === i % 3).length)); this.people.forEach((p, i) => this.send(p, start, null, i * 3.1 % FAR));
  }
  private mesh(f: Folk, material: THREE.Material, shadow: boolean, n: number) {
    const g = new THREE.BufferGeometry(), who = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), lit = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(f.position, v => v / 1e4), 3)); g.setAttribute("normal", new THREE.BufferAttribute(f.normal, 3, true)); g.setAttribute("kind", new THREE.BufferAttribute(f.kind, 1)); g.setAttribute("bone", new THREE.BufferAttribute(f.bone, 4)); g.setAttribute("weight", new THREE.BufferAttribute(f.weight, 4, true)); g.setAttribute("who", who); g.setAttribute("lit", lit); g.setIndex(new THREE.BufferAttribute(f.index, 1));
    const mesh = new THREE.InstancedMesh(g, material, n); mesh.receiveShadow = !shadow; mesh.frustumCulled = false; mesh.renderOrder = shadow ? 2 : 0; this.group.add(mesh); this.trash.push(g, mesh); return { mesh, who, lit };
  }
  /** Gives a person a new place around you: far away, and rather where you are not looking. */
  private send(p: Person, near: Spot, look: Spot | null, off?: number) {
    let best = -Infinity; const r = this.random;
    for (let i = 0; i < 14; i++) {
      const loop = this.loops[Math.floor(r() * this.loops.length)], at = r() * loop.length, q = loop.at(at), d = Math.hypot(q.x - near.x, q.z - near.z), ahead = look ? ((q.x - near.x) * look.x + (q.z - near.z) * look.z) / (d || 1) : 0; if (d < (look ? 34 : 5) || d > FAR) continue;
      const crowded = this.people.some(o => o !== p && o.shown && Math.hypot(o.x - q.x, o.z - q.z) < 4) ? 60 : 0, score = -Math.abs(d - (off ?? 62)) - crowded - (ahead > .4 ? (FAR - d) * .8 : 0); if (score > best) { best = score; Object.assign(p, { loop, at, way: r() < .5 ? 1 : -1 }); }
    }
    p.side = 0; p.shown = look ? 0 : 1; p.sun = -1; const q = p.loop.at(p.at); p.x = q.x; p.z = q.z;
  }
  update(dt: number, count: number, me: Spot & { r: number }, eye: Spot, look: Spot, patches: Patches) {
    this.tick++; const { people, world, dummy: d } = this, seen = this.meshes.map(() => 0), ease = (k: number) => 1 - Math.exp(-dt * k);
    people.forEach((p, i) => {
      const body = this.bodies[i], guest = this.guests[people.length - 1 - i]; if (!guest && p.guest) { p.guest = false; this.send(p, me, look); } if (!guest && i >= count) { p.shown = 0; body.x = 1e6; return; }
      let x: number, z: number;
      if (guest) { ({ x, z } = guest); p.guest = true; p.shown = Math.min(1, p.shown + dt * 4); p.speed = guest.speed; p.stand += ((p.speed < .25 ? 1 : 0) - p.stand) * ease(7); p.phase += dt * p.speed / (strideLength(p.pace) * p.tall); p.turn = guest.turn; p.x = x; p.z = z; body.x = 1e6; } else {
        const far = Math.hypot(p.x - me.x, p.z - me.z); if (far > FAR + 8) this.send(p, me, look); p.shown = Math.min(1, p.shown + dt * .9);
        // look ahead: who is in the way, and on which side is there room?
        const a = p.loop.at(p.at), b = p.loop.at(p.at + p.way), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l; let wanted = p.pace, aside = -.3; // everybody keeps to the right
        const mind = (x: number, z: number, r: number, slow: number) => { const u = (x - p.x) * fx + (z - p.z) * fz, v = (x - p.x) * fz - (z - p.z) * fx; if (u < -.2 || u > 2.6 || Math.abs(v) > r + .75) return; aside += (v > 0 ? -1 : 1) * (r + .55) * (1 - Math.max(0, u - 1.4) / 1.6); if (u < .95 + r && Math.abs(v) < r + .3) wanted = Math.min(wanted, slow); };
        if (far < 9) mind(me.x, me.z, me.r, 0); for (let k = 0; k < count; k++) if (k !== i && Math.abs(people[k].x - p.x) < 3 && Math.abs(people[k].z - p.z) < 3) mind(people[k].x, people[k].z, .2, people[k].way === p.way && people[k].loop === p.loop ? people[k].speed * .9 : .4);
        p.side += (Math.max(-.75, Math.min(.55, aside * p.way)) * p.way - p.side) * ease(2.2); p.speed += (wanted - p.speed) * ease(5); p.stand += ((p.speed < .25 ? 1 : 0) - p.stand) * ease(7); p.at += p.speed * p.way * dt; p.phase += dt * p.speed / (strideLength(p.pace) * p.tall);
        const q = p.loop.at(p.at); x = q.x + fz * p.side; z = q.z - fx * p.side; const turn = Math.atan2(x - p.x || fx, z - p.z || fz); if (dt && Math.hypot(x - p.x, z - p.z) > .002) p.turn += Math.atan2(Math.sin(turn - p.turn), Math.cos(turn - p.turn)) * ease(9); if (!dt || p.sun < 0) p.turn = Math.atan2(fx, fz); p.x = body.x = x; p.z = body.z = z;
      }
      const y = world.height(x, z);
      if (p.sun < 0 || (this.tick + i) % 8 === 0) { p.rise = (world.height(x - SUN[0] * 8, z - SUN[2] * 8) - y) / 8; const s = world.sunny(x, y + 1, z) ? 1 : 0; p.sun = p.sun < 0 ? s : p.sun + (s - p.sun) * Math.min(1, dt * 30); }
      const ex = x - eye.x, ez = z - eye.z; if (ex * look.x + ez * look.z < -16) return; // behind the camera, and the shadow too
      const away = Math.hypot(ex, ez), dark = p.sun * p.shown * Math.min(1, Math.max(0, (SHADES - away) / 14)); d.position.set(x, y, z); d.rotation.y = p.turn; d.scale.setScalar(p.tall); d.updateMatrix(); patches.add(x, y, z, p.turn, .42, .42);
      for (const k of dark > .02 ? [away < NEAR ? 0 : 3, 6] : [away < NEAR ? 0 : 3]) { const m = this.meshes[k + p.style], n = seen[k + p.style]++; m.mesh.setMatrixAt(n, d.matrix); m.who.setXYZW(n, i, p.phase, p.stand, p.shown); m.lit.setXY(n, dark, p.rise); }
    });
    this.meshes.forEach((m, i) => { m.mesh.count = seen[i]; m.mesh.instanceMatrix.needsUpdate = m.who.needsUpdate = m.lit.needsUpdate = true; });
  }
  dispose() { this.trash.forEach(t => t.dispose()); }
}
