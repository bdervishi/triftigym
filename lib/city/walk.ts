import * as THREE from "three";
import { drawFacades, drawNoise } from "./facades";
import { Figure } from "./figure";
import { groundMaterial, houseMaterial, skyMaterial } from "./materials";
import type { Street } from "./pack";
import { Picture } from "./picture";
import { buildProps, type Block } from "./props";
import { Pace, QUALITIES } from "./quality";
import { SUN, Way, World, type Spot } from "./world";

export type Report = NonNullable<ReturnType<Pace["report"]>> & { size: string; graphics: string };
export type Status = { left: number; follow: boolean; edge: boolean; report: Report | null };
type Options = { calm: boolean; touch: boolean; step?: number; onStatus(status: Status): void; onArrive(): void; onLost(): void };
/** Down one street of the Kreis 4 to the Helvetiaplatz, in LV95 metres without the first digits. */
const CORNERS: [number, number][] = [[369, 668], [340, 698], [304.5, 735], [268, 768], [236, 797], [214, 813], [196, 824]];
const REACH = 52, turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** A walk through one real street. Owns the canvas; the page around it only passes on what fingers and keys do. */
export class StreetWalk {
  private readonly renderer: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly camera = new THREE.PerspectiveCamera(50, 1, .1, 900); private readonly picture: Picture;
  private readonly world: World; private readonly way: Way; private readonly figure: Figure; private readonly blocks: Block[]; private readonly friend = new THREE.Group(); private readonly pace: Pace; private readonly trash: { dispose(): void }[] = [];
  private frame = 0; private last = 0; private told = 0; private speed = 0; private heading: number; private looking: number; private tilt = .06; private touched = -10; private clock = 0; private light = 1; private arrived = false; private follow = false; private edge = false; private distance = 3.4;
  private readonly stick = { x: 0, y: 0 }; place: Spot;

  constructor(private readonly canvas: HTMLCanvasElement, street: Street, private readonly options: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    canvas.addEventListener("webglcontextlost", this.lost);
    const { renderer, scene } = this; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
    this.pace = new Pace(options.step ?? (options.touch ? 1 : 2), options.step !== undefined); this.world = new World(street);
    const to = ([x, y]: [number, number]): Spot => ({ x: x - street.centre[0], z: -y - street.centre[1] }), corners = CORNERS.map(to); this.way = new Way(corners, 1.1);
    const crisp = renderer.capabilities.getMaxAnisotropy(), facades = drawFacades(options.touch ? 384 : 512, Math.min(crisp, options.touch ? 4 : 8)), noise = drawNoise(); this.trash.push(facades.colour, facades.matter, facades.rooms, noise);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial()); dome.frustumCulled = false; dome.renderOrder = -1;
    const only = new THREE.Scene(); only.add(dome); const maker = new THREE.PMREMGenerator(renderer), around = maker.fromScene(only, .02); maker.dispose(); scene.environment = around.texture; scene.environmentIntensity = .5; scene.add(dome); this.trash.push(around, dome.geometry, dome.material);

    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(street.house.position, 3, true)); g.setAttribute("face", new THREE.BufferAttribute(street.house.face, 4, true)); g.setAttribute("wall", new THREE.BufferAttribute(street.house.wall, 4, true));
    const houses = new THREE.Mesh(g, houseMaterial(facades, noise)); houses.scale.setScalar(327.67); houses.castShadow = houses.receiveShadow = true; scene.add(houses); this.trash.push(g, houses.material);

    const area = new THREE.DataTexture(street.area, street.size * 2, street.size * 2, THREE.RGBAFormat); area.magFilter = area.minFilter = THREE.LinearFilter; area.needsUpdate = true;
    const land = this.land(street), ground = new THREE.Mesh(land, groundMaterial(area, noise, street.size)); ground.receiveShadow = true; scene.add(ground); this.trash.push(area, land, ground.material);

    const props = buildProps(this.world, this.way); scene.add(props.group); this.blocks = props.blocks; this.trash.push(props); this.thread(); this.crossing(to([229.5, 805]), .8);
    this.figure = new Figure(street.walker); scene.add(this.figure.group); this.trash.push(this.figure); this.sunlight(corners);
    this.picture = new Picture(renderer, noise, new THREE.Vector3(...SUN)); this.trash.push(this.picture);
    this.place = this.way.at(2); const ahead = this.way.at(8); this.heading = this.looking = Math.atan2(ahead.x - this.place.x, ahead.z - this.place.z); this.resize(); this.move(0);
  }

  /** The ground follows the terrain; around the street it is fine enough to show the kerb. */
  private land(street: Street) {
    const steps = 128, plane = new THREE.PlaneGeometry(street.size, street.size, steps, steps).rotateX(-Math.PI / 2), p = plane.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.world.height(p.getX(i), p.getZ(i)) - this.world.pavement(p.getX(i), p.getZ(i)) * .1); plane.computeVertexNormals(); return plane;
  }
  private sunlight(corners: Spot[]) {
    const light = new THREE.DirectionalLight(0xffab60, 11), xs = corners.map(c => c.x), zs = corners.map(c => c.z), mid = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 12, (Math.min(...zs) + Math.max(...zs)) / 2), sun = new THREE.Vector3(...SUN);
    light.position.copy(mid).addScaledVector(sun, 330); light.target.position.copy(mid); light.castShadow = true; const s = light.shadow, edge = this.options.touch ? 2048 : 4096; s.mapSize.set(edge, edge); Object.assign(s.camera, { left: -78, right: 78, top: 46, bottom: -44, near: 1, far: 720 }); s.bias = -.0004; s.normalBias = .05; s.radius = 2.5;
    this.scene.add(light, light.target); this.renderer.shadowMap.needsUpdate = true; this.trash.push(light);
  }
  /** The green thread leads the way; the little friend from the films waits at its end. */
  private thread() {
    const points: THREE.Vector3[] = []; for (let t = 4; t <= this.way.length - 1; t += 1) { const a = this.way.at(t), b = this.way.at(t - 1), o = .6 + .8 * Math.max(0, 1 - (this.way.length - t) / 7), p = { x: a.x - (a.z - b.z) * o, z: a.z + (a.x - b.x) * o }; points.push(new THREE.Vector3(p.x, this.world.height(p.x, p.z) + .05, p.z)); }
    const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, .042, 8), glow = new THREE.MeshStandardMaterial({ color: 0x1fae66, roughness: .45, emissive: 0x19d67a, emissiveIntensity: .9 }), thread = new THREE.Mesh(line, glow); thread.receiveShadow = true; this.scene.add(thread);
    const ball = new THREE.SphereGeometry(.42, 40, 28), skin = new THREE.MeshPhysicalMaterial({ color: 0x35df89, roughness: .38, clearcoat: .6, clearcoatRoughness: .3, emissive: 0x0b6b40, emissiveIntensity: .35 }), white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3, emissive: 0xffffff, emissiveIntensity: .25 }), black = new THREE.MeshStandardMaterial({ color: 0x141b17, roughness: .2 });
    const eye = new THREE.Mesh(ball, white), pupil = new THREE.Mesh(ball, black); eye.scale.setScalar(.40); eye.position.set(0, .10, .31); pupil.scale.setScalar(.21); pupil.position.set(0, .11, .425); this.friend.add(new THREE.Mesh(ball, skin), eye, pupil);
    const last = this.way.at(this.way.length), before = this.way.at(this.way.length - 1), end = { x: last.x - (last.z - before.z) * 1.4, z: last.z + (last.x - before.x) * 1.4 }; this.friend.position.set(end.x, this.world.height(end.x, end.z) + .42, end.z); this.scene.add(this.friend); this.trash.push(line, glow, ball, skin, white, black);
  }
  /** Yellow stripes, as Swiss crossings have them. */
  private crossing(at: Spot, turn: number) {
    const parts = new THREE.InstancedMesh(new THREE.PlaneGeometry(.5, 3).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc99a1e, roughness: .75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), 14), dummy = new THREE.Object3D(); let n = 0;
    for (let k = -7; k < 7; k++) { const x = at.x + Math.cos(turn) * k, z = at.z - Math.sin(turn) * k; if (this.world.kerb(x, z) < .35) continue; dummy.position.set(x, this.world.height(x, z) + .012, z); dummy.rotation.y = turn; dummy.updateMatrix(); parts.setMatrixAt(n++, dummy.matrix); } parts.count = n; parts.receiveShadow = true; this.scene.add(parts); this.trash.push(parts, parts.geometry, parts.material as THREE.Material);
  }

  /** Compiles everything in the background, so the first step does not stutter. */
  async warm() { await this.renderer.compileAsync(this.scene, this.camera); this.picture.draw(this.scene, this.camera); }
  start() { if (this.frame) return; this.last = performance.now(); const loop = (now: number) => { this.frame = requestAnimationFrame(loop); const ms = now - this.last; this.last = now; if (this.pace.add(ms)) this.resize(); this.step(Math.min(.05, ms / 1000)); this.tell(now); }; this.frame = requestAnimationFrame(loop); }
  stop() { cancelAnimationFrame(this.frame); this.frame = 0; }
  /** Thumb or arrow keys: x to the right, y ahead, together at most 1. */
  steer(x: number, y: number) { this.stick.x = x; this.stick.y = y; if (Math.hypot(x, y) > .2) this.follow = false; }
  look(dx: number, dy: number) { this.looking -= dx; this.tilt = Math.min(.55, Math.max(-.42, this.tilt + dy)); this.touched = this.clock; }
  lead(on: boolean) { this.follow = on; this.touched = -10; }
  again() { this.place = this.way.at(2); const ahead = this.way.at(8); this.heading = this.looking = Math.atan2(ahead.x - this.place.x, ahead.z - this.place.z); this.arrived = false; this.speed = 0; }
  /** Puts the walker somewhere on the way. For pictures and tests. */
  jump(metres: number, back = 0) { const a = this.way.at(metres), b = this.way.at(metres + 3); this.place = a; this.heading = Math.atan2(b.x - a.x, b.z - a.z); this.looking = this.heading + back; this.touched = this.clock + 1e6; this.distance = 3.4; }
  step(dt: number) { this.clock += dt; this.move(dt); this.picture.draw(this.scene, this.camera); }

  private move(dt: number) {
    const { stick } = this; let wanted = 0, aim = this.heading; const near = this.way.nearest(this.place);
    if (this.follow) { const goal = this.way.at(near.at + 3.2); aim = Math.atan2(goal.x - this.place.x, goal.z - this.place.z); wanted = this.way.length - near.at < 2.4 ? 0 : 1.75; }
    else { const push = Math.min(1, Math.hypot(stick.x, stick.y)); if (push > .12) { aim = this.looking - Math.atan2(stick.x, stick.y); wanted = push > .92 ? 4.1 : push * 2; } }
    const ease = (k: number) => 1 - Math.exp(-dt * k), turn = turnTo(this.heading, aim); this.speed += (wanted - this.speed) * ease(wanted > this.speed ? 4 : 8); this.heading += turn * ease(7);
    const from = this.place, length = this.speed * dt * Math.max(.25, Math.cos(turn)); let next = this.world.walk(from, Math.sin(this.heading) * length, Math.cos(this.heading) * length);
    for (const b of this.blocks) { const dx = next.x - b.x, dz = next.z - b.z, d = Math.hypot(dx, dz), min = b.r + .34; if (d < min && d > 1e-4) next = { x: b.x + dx / d * min, z: b.z + dz / d * min }; }
    const off = this.way.nearest(next); this.edge = off.off > REACH; if (this.edge && off.off > near.off) next = from; this.place = next;
    const real = dt ? Math.hypot(next.x - from.x, next.z - from.z) / dt : 0; if (dt && real < this.speed * .5) this.speed += (real - this.speed) * ease(10);
    const y = this.world.height(next.x, next.z), group = this.figure.group; group.position.set(next.x, dt ? group.position.y + (y - group.position.y) * ease(16) : y, next.z); group.rotation.y = this.heading;
    this.light += ((this.world.sunny(next.x, y + 1, next.z) ? 1 : 0) - this.light) * (dt ? ease(5) : 1);
    this.figure.update(dt, this.speed, turn, this.light, (this.world.height(next.x - SUN[0] * 8, next.z - SUN[2] * 8) - y) / 8);
    if (this.clock - this.touched > 1.4 && this.speed > .4) { const d = turnTo(this.looking, this.heading); this.looking += d * ease((this.follow ? 1.6 : 1.1) * Math.max(0, Math.cos(d / 2))); this.tilt += (.06 - this.tilt) * ease(.8); }
    if (!this.options.calm) { this.friend.position.y += (this.world.height(this.friend.position.x, this.friend.position.z) + .42 + Math.abs(Math.sin(this.clock * 2.6)) * .16 - this.friend.position.y); }
    this.friend.rotation.y = Math.atan2(next.x - this.friend.position.x, next.z - this.friend.position.z);
    this.view(dt, y);
    if (!this.arrived && Math.hypot(next.x - this.friend.position.x, next.z - this.friend.position.z) < 3.2) { this.arrived = true; this.follow = false; this.options.onArrive(); }
  }
  /** The camera stands behind the right shoulder and comes closer when a wall is in the way. */
  private view(dt: number, y: number) {
    const s = Math.sin(this.looking), c = Math.cos(this.looking), up = Math.cos(this.tilt), side = .46, px = this.place.x - c * side, pz = this.place.z + s * side, want = this.camera.aspect < 1 ? 3.9 : 3.3; let free = want;
    for (let t = .6; t <= want; t += .2) if (this.world.room(px - s * t * up, pz - c * t * up) < .38) { free = Math.max(.7, t - .2); break; }
    this.distance += (free - this.distance) * (free < this.distance || !dt ? 1 : 1 - Math.exp(-dt * 3)); const d = this.distance * up, x = px - s * d, z = pz - c * d;
    this.camera.position.set(x, Math.max(this.world.height(x, z) + .3, y + 1.52 + Math.sin(this.tilt) * this.distance), z); this.camera.lookAt(px + s * 6, y + 1.62 - Math.sin(this.tilt) * 6, pz + c * 6); this.camera.updateMatrixWorld();
  }
  resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), q = QUALITIES[this.pace.step], ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(q.pixels / (w * h))); this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 62 : 50; this.camera.updateProjectionMatrix(); this.picture.setup(this.canvas.width, this.canvas.height, q);
  }
  report(): Report | null {
    const r = this.pace.report(), gl = this.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"); return r && { ...r, size: `${this.canvas.width} × ${this.canvas.height}`, graphics: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) };
  }
  private tell(now: number) { if (now - this.told < 500) return; this.told = now; this.options.onStatus({ left: Math.max(0, Math.round(this.way.length - this.way.nearest(this.place).at)), follow: this.follow, edge: this.edge, report: this.report() }); }
  private readonly lost = (event: Event) => { event.preventDefault(); this.stop(); this.options.onLost(); };
  dispose() { this.stop(); this.canvas.removeEventListener("webglcontextlost", this.lost); this.trash.forEach(t => t.dispose()); this.renderer.dispose(); }
}
