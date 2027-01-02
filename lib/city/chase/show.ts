import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Parked } from "../cars";
import { patch, swap } from "../materials";
import { flatShadow } from "../shade";
import { addLight } from "../studio";
import type { Spot, World } from "../world";
import { BALL, GATE } from "./balance";
import type { Loose, Sort } from "./debris";
import type { Light } from "./round";
/** Everything the chase adds to the street. One drawing call per sort of thing, however many there are. */
/** Covers the wet street, so the sun's reflection does not swallow it. */
const onTop = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
const ORANGE = 0xff7a1a, WHITE = 0xf3f1ea;
type Part = [THREE.BufferGeometry, number];
const coloured = (parts: Part[]) => { const all = mergeGeometries(parts.map(([g, colour]) => { const c = new THREE.Color(colour), flat = g.index ? g.toNonIndexed() : g, n = flat.attributes.position.count; flat.deleteAttribute("uv"); flat.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); return flat; })); parts.forEach(([g]) => g.dispose()); return all; };
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** Measured around the middle, as the things that tumble need it. */
const SHAPES: Record<Sort, () => THREE.BufferGeometry> = {
  gate: () => { const w = GATE.wide, n = 7, parts: Part[] = []; for (const y of [.15, -.06]) for (let i = 0; i < n; i++) parts.push([box(w / n, .16, .035, (i - 3) * w / n, y, 0), i % 2 ? WHITE : ORANGE]); for (const x of [-.72, .72]) parts.push([box(.05, .5, .05, x, 0, 0), 0x2a2d30], [box(.07, .05, .46, x, -.235, 0), 0x2a2d30]); return coloured(parts); },
  cone: () => coloured([[box(.3, .035, .3, 0, -.232, 0), 0x2a2d30], [new THREE.CylinderGeometry(.088, .125, .17, 12, 1, true).translate(0, -.13, 0), ORANGE], [new THREE.CylinderGeometry(.06, .088, .13, 12, 1, true).translate(0, .02, 0), WHITE], [new THREE.CylinderGeometry(.02, .06, .165, 12).translate(0, .1675, 0), ORANGE]]),
  carton: () => coloured([[box(.48, .36, .38), 0xa9784a], [box(.484, .364, .07), 0xcfae7d], [box(.1, .13, .004, .13, -.04, .191), WHITE], [box(.004, .012, .382, .241, .1), 0x7c5531]]),
  ball: () => { const g = new THREE.SphereGeometry(BALL.radius, 22, 15).toNonIndexed(), p = g.attributes.position, c = new THREE.Color(), out = new Float32Array(p.count * 3); g.deleteAttribute("uv"); for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 / BALL.radius; c.set(Math.abs(y) < .1 || Math.abs(Math.abs(y) - .55) < .09 ? 0xffb061 : 0xe85d0c); for (let k = 0; k < 3; k++) out.set([c.r, c.g, c.b], (i + k) * 3); } g.setAttribute("color", new THREE.BufferAttribute(out, 3)); return g; },
};
const HINGE = { x: .86, z: -.84 }, LONG = 1.12;
const door = () => coloured([[box(LONG, .62, .06, -LONG / 2, .64, 0), 0xffffff], [box(LONG - .1, .5, .03, -LONG / 2, .64, .045), 0x1a1c1f], [box(.05, .44, .045, -.1, 1.14, .05), 0x16181a], [box(.05, .44, .045, -LONG + .05, 1.14, .05), 0x16181a], [box(LONG - .1, .045, .045, -LONG / 2, 1.36, .05), 0x16181a], [box(.16, .03, .03, -LONG + .18, .86, -.04), 0x16181a]]);

export type Warning = { x: number; z: number; turn: number; wide: number; long: number; /** 0 to 1: how close it is. */ near: number };
const SPARKS = 260;

export class Show {
  readonly group = new THREE.Group(); private readonly trash: { dispose(): void }[] = []; private readonly d = new THREE.Object3D(); private readonly tone = new THREE.Color(); private time = 0;
  private readonly loose: Record<Sort, { mesh: THREE.InstancedMesh; shadow: THREE.InstancedMesh; lit: THREE.InstancedBufferAttribute }>; private readonly lights: THREE.InstancedMesh; private readonly strips: THREE.InstancedMesh; private readonly strip: THREE.InstancedBufferAttribute;
  private readonly doors: THREE.InstancedMesh; private readonly holes: THREE.InstancedMesh; private readonly open = new Map<number, { now: number; goal: number }>();
  private readonly sparks: THREE.Points; private readonly fly = new Float32Array(SPARKS * 8); private next = 0; private live = 0;
  constructor(private readonly world: World, private readonly parked: readonly Parked[], most: number, private readonly calm: boolean) {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62 }); this.trash.push(paint);
    const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, order = 0) => { const mesh = new THREE.InstancedMesh(g, m, n); mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = order; this.group.add(mesh); this.trash.push(mesh); return mesh; };
    const sort = (s: Sort, n: number) => { const g = SHAPES[s](), lit = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2), dark = flatShadow({ key: "loose" }); g.setAttribute("lit", lit); const mesh = many(g, paint, n), shadow = many(g, dark, n, 2); mesh.receiveShadow = true; shadow.instanceMatrix = mesh.instanceMatrix; mesh.setColorAt(0, this.tone.set(0xffffff)); this.trash.push(g, dark); return { mesh, shadow, lit }; };
    this.loose = { gate: sort("gate", 24), cone: sort("cone", 30), carton: sort("carton", most), ball: sort("ball", 24) };
    const orb = new THREE.IcosahedronGeometry(.17, 2), glow = new THREE.MeshStandardMaterial({ color: 0x0c3a22, emissive: 0x35ff95, emissiveIntensity: 2.6, roughness: .4 }); this.lights = many(orb, glow, 110); this.trash.push(orb, glow);
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bands = new THREE.ShaderMaterial({ ...onTop, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, uniforms: { time: { value: 0 } },
      vertexShader: "attribute vec3 strip; varying vec2 p, size; varying float near; void main() { p = (uv - .5) * strip.xy; size = strip.xy; near = strip.z; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform float time; varying vec2 p, size; varying float near; void main() { vec2 q = size * .5 - abs(p); float e = min(q.x, q.y), w = fwidth(e) + .01, s = (p.x + p.y) * 1.25 - time * (.8 + near * 1.6), f = fwidth(s) + .01, band = smoothstep(.5 - f, .5 + f, abs(fract(s) - .5) * 2.), rim = 1. - smoothstep(.07, .07 + w, e), beat = .72 + .28 * sin(time * (6. + near * 10.)); float paint = max(rim, band); gl_FragColor = vec4(mix(vec3(.012), vec3(2.1, .62, .05) * beat, paint), smoothstep(0., w, e) * (.5 + near * .5) * mix(.8, 1., paint)); }" });
    this.strip = new THREE.InstancedBufferAttribute(new Float32Array(16 * 3), 3); flat.setAttribute("strip", this.strip); this.strips = many(flat, bands, 16, 1); this.trash.push(flat, bands);
    const leaf = door(), hole = box(LONG - .04, .98, .02, -LONG / 2, .86, 0), inside = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: .9, emissive: 0xffb45e, emissiveIntensity: .35 }); this.doors = many(leaf, paint, 8); this.doors.setColorAt(0, this.tone.set(0xffffff)); this.holes = many(hole, inside, 8); this.trash.push(leaf, hole, inside);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3)); g.setAttribute("look", new THREE.BufferAttribute(new Float32Array(SPARKS * 4), 4)); g.setDrawRange(0, 0);
    const dots = new THREE.ShaderMaterial({ ...addLight, uniforms: { tall: { value: 800 } }, vertexShader: "attribute vec4 look; varying vec4 c; uniform float tall; void main() { c = vec4(look.rgb, 1.); vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = look.a * tall / max(.3, -m.z); }", fragmentShader: "varying vec4 c; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c.rgb, smoothstep(1., .1, r)); }" });
    this.sparks = new THREE.Points(g, dots); this.sparks.frustumCulled = false; this.sparks.renderOrder = 4; this.group.add(this.sparks); this.trash.push(g, dots);
  }
  /** Sparks fly apart from one place: colour, how many, how fast, how big, and the speed they share. */
  burst(p: { x: number; y: number; z: number }, colour: [number, number, number], n: number, fast: number, size: number, vx = 0, vz = 0) {
    const look = this.sparks.geometry.attributes.look as THREE.BufferAttribute, pos = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < (this.calm ? Math.ceil(n / 3) : n); i++) { const k = this.next = (this.next + 1) % SPARKS, a = Math.random() * 6.283, up = Math.random() * 1.6 - .3, f = fast * (.35 + Math.random() * .65), long = .35 + Math.random() * .4; pos.setXYZ(k, p.x, p.y, p.z); this.fly.set([vx + Math.cos(a) * f, up * f, vz + Math.sin(a) * f, long, long, size * (.6 + Math.random() * .6), 0, 0], k * 8); look.setXYZW(k, ...colour, size); this.live = Math.max(this.live, k + 1); }
  }
  swing(car: number, goal: number) { this.open.set(car, { now: this.open.get(car)?.now ?? 0, goal }); }
  shut() { this.open.forEach(o => { o.goal = 0; }); }
  /** Where the lights are: given by the chase, as it knows which way one rides. */
  update(dt: number, eye: THREE.Vector3, tall: number, loose: readonly Loose[], lights: { light: Light; at: Spot; pulled: number }[], rider: THREE.Vector3, warnings: readonly Warning[]) {
    this.time += dt; const { d, world } = this, turned = this.calm ? 0 : this.time;
    for (const s of Object.keys(this.loose) as Sort[]) this.loose[s].mesh.count = 0;
    for (const b of loose) { const { mesh, lit } = this.loose[b.sort], n = mesh.count; if (n >= mesh.instanceMatrix.count || !b.size) continue; d.position.copy(b.p); d.quaternion.copy(b.q); const k = b.size * b.half[1] / (b.sort === "gate" ? .26 : b.sort === "cone" ? .25 : b.sort === "carton" ? .18 : BALL.radius); d.scale.setScalar(k); d.updateMatrix(); mesh.setMatrixAt(n, d.matrix); mesh.setColorAt(n, this.tone.setHSL(.08, .15, b.sort === "carton" ? .72 + .26 * b.tint : 1)); lit.setXY(n, Math.hypot(b.p.x - eye.x, b.p.z - eye.z) < 55 ? b.sun : 0, 0); mesh.count = n + 1; }
    for (const s of Object.keys(this.loose) as Sort[]) { const { mesh, shadow, lit } = this.loose[s]; shadow.count = mesh.count; if (mesh.count) { mesh.instanceMatrix.needsUpdate = lit.needsUpdate = mesh.instanceColor!.needsUpdate = true; } }
    let n = 0; for (const { light, at, pulled } of lights) { if (n >= 110) break; const y = world.height(at.x, at.z) + light.y + Math.sin(turned * 3 + light.u) * .05; d.position.set(at.x, y, at.z); if (pulled > 0) d.position.lerp(rider, pulled * pulled); d.rotation.set(0, turned * 2, 0); d.scale.setScalar((light.y > 1 ? 1.25 : 1) * (1 - pulled * .55)); d.updateMatrix(); this.lights.setMatrixAt(n++, d.matrix); } this.lights.count = n; this.lights.instanceMatrix.needsUpdate = true;
    (this.strips.material as THREE.ShaderMaterial).uniforms.time.value = this.calm ? 0 : this.time; n = 0; for (const w of warnings) { if (n >= 16) break; d.position.set(w.x, world.height(w.x, w.z) + .035, w.z); d.rotation.set(0, w.turn, 0); d.scale.set(w.wide, 1, w.long); d.updateMatrix(); this.strips.setMatrixAt(n, d.matrix); this.strip.setXYZ(n++, w.wide, w.long, Math.min(1, Math.max(0, w.near))); } this.strips.count = n; this.strips.instanceMatrix.needsUpdate = this.strip.needsUpdate = true;
    n = 0; for (const [car, o] of this.open) { o.now += (o.goal - o.now) * (1 - Math.exp(-dt * 13)); if (o.now < .01) { if (!o.goal) this.open.delete(car); continue; } if (n >= 8) break; const p = this.parked[car], c = Math.cos(p.turn), s = Math.sin(p.turn), x = p.x + c * HINGE.x + s * HINGE.z, z = p.z - s * HINGE.x + c * HINGE.z, y = world.height(p.x, p.z); d.scale.setScalar(1); d.position.set(x, y, z); d.rotation.set(0, p.turn + .04, 0); d.updateMatrix(); this.holes.setMatrixAt(n, d.matrix); d.position.x -= s * .03; d.position.z -= c * .03; d.rotation.set(0, p.turn - o.now, 0); d.updateMatrix(); this.doors.setMatrixAt(n, d.matrix); this.doors.setColorAt(n++, this.tone.set(p.colour)); }
    this.doors.count = this.holes.count = n; if (n) { this.doors.instanceMatrix.needsUpdate = this.holes.instanceMatrix.needsUpdate = this.doors.instanceColor!.needsUpdate = true; }
    const pos = this.sparks.geometry.attributes.position as THREE.BufferAttribute, look = this.sparks.geometry.attributes.look as THREE.BufferAttribute, f = this.fly; let last = 0;
    for (let k = 0; k < this.live; k++) { const i = k * 8; if (f[i + 3] <= 0) continue; f[i + 3] -= dt; f[i + 1] -= 5 * dt; const drag = Math.exp(-dt * 2.2); f[i] *= drag; f[i + 2] *= drag; pos.setXYZ(k, pos.getX(k) + f[i] * dt, pos.getY(k) + f[i + 1] * dt, pos.getZ(k) + f[i + 2] * dt); look.setW(k, f[i + 3] > 0 ? f[i + 5] * Math.min(1, f[i + 3] / f[i + 4] * 1.4) : 0); if (f[i + 3] > 0) last = k + 1; }
    this.live = last; this.sparks.geometry.setDrawRange(0, last); if (last) pos.needsUpdate = look.needsUpdate = true; (this.sparks.material as THREE.ShaderMaterial).uniforms.tall.value = tall;
  }
  dispose() { this.trash.forEach(t => t.dispose()); }
}
/** A few pigeons pick at the ground until somebody comes, then they are off over the roofs. */
export class Pigeons {
  readonly mesh: THREE.InstancedMesh; private readonly beat: THREE.InstancedBufferAttribute; private readonly d = new THREE.Object3D(); private birds: { x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number; up: boolean }[] = []; private time = 0;
  constructor(private readonly world: World, private readonly most = 14) {
    const wing = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([s * .03, .12, .07, s * .03, .12, -.07, s * .27, .12, -.03], 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(6, 2)); return g; }, body = coloured([[new THREE.SphereGeometry(1, 8, 6).scale(.055, .055, .12).translate(0, .11, 0), 0x6d737c], [new THREE.SphereGeometry(.035, 7, 5).translate(0, .18, .1), 0x3d4a52], [box(.05, .008, .09, 0, .11, -.14), 0x4a4f57], [wing(1), 0x8b919b], [wing(-1), 0x8b919b]]);
    this.beat = new THREE.InstancedBufferAttribute(new Float32Array(most), 1); body.setAttribute("beat", this.beat); const coat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), "pigeon", {}, s => { s.vertexShader = swap(s.vertexShader, [["#include <common>", "#include <common>\nattribute float beat;"], ["#include <begin_vertex>", "#include <begin_vertex>\nfloat out1 = max(0., abs(position.x) - .06); transformed.y += beat > 0. ? out1 * sin(beat) * 1.3 : 0.; transformed.x = beat > 0. ? transformed.x : clamp(transformed.x, -.06, .06);"]]); });
    this.mesh = new THREE.InstancedMesh(body, coat, most); this.mesh.frustumCulled = false; this.mesh.count = 0;
  }
  land(places: Spot[]) { this.birds = places.flatMap((p, k) => Array.from({ length: 7 }, (_, i) => { const a = i * 2.4 + k, r = .25 + i * .13, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; return { x, z, y: this.world.height(x, z), vx: 0, vy: 0, vz: 0, turn: a * 1.7, up: false }; })).slice(0, this.most); }
  /** Returns true in the moment they take off. */
  update(dt: number, me: Spot, heading: number) {
    this.time += dt; let off = false; const d = this.d;
    this.birds.forEach((b, i) => {
      if (!b.up && Math.hypot(b.x - me.x, b.z - me.z) < 5.5 + i % 3 * .5) { b.up = off = true; const a = heading + (Math.random() - .5) * 1.5; b.vx = Math.sin(a) * (5 + Math.random() * 3); b.vz = Math.cos(a) * (5 + Math.random() * 3); b.vy = 2.6 + Math.random() * 1.6; b.turn = a; }
      if (b.up) { b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt; b.vy = Math.min(5, b.vy + 2.2 * dt); }
      d.position.set(b.x, b.y, b.z); d.rotation.set(b.up ? -.35 : Math.max(0, Math.sin(this.time * 3 + i * 2)) * .5, b.turn, 0, "YXZ"); d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix); this.beat.setX(i, b.up ? 1 + this.time * 34 + i : 0);
    });
    this.birds = this.birds.filter(b => b.y < 60); this.mesh.count = this.birds.length; if (this.birds.length) this.mesh.instanceMatrix.needsUpdate = this.beat.needsUpdate = true; return off;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
