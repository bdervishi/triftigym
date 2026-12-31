import * as THREE from "three";
import { Bike, BikeRack, leaning, ride, TOP, type Ride } from "./bike";
import { Cars, type Hindrance } from "./cars";
import { Crowd } from "./crowd";
import { drawFacades, drawNoise } from "./facades";
import { Figure } from "./figure";
import { angle, around, type Loop } from "./lanes";
import { groundMaterial, houseMaterial, skyMaterial } from "./materials";
import type { Street } from "./pack";
import { Picture } from "./picture";
import { buildProps, type Block } from "./props";
import { PLACES, QUARTER, MIN_WISHES } from "./places";
import { Pace, QUALITIES } from "./quality";
import { Patches } from "./shade";
import { StudioFront, threadMaterial, WishColumn } from "./studio";
import { keepRight, SUN, type Way, World, type Spot } from "./world";

export type Report = NonNullable<ReturnType<Pace["report"]>> & { size: string; graphics: string };
export type Status = { left: number; follow: boolean; edge: boolean; /** Is a bicycle within reach, or in use? */ bike: "near" | "on" | null; speed: number; /** The studio one stands in front of. */ studio: string | null; report: Report | null };
type Options = { calm: boolean; touch: boolean; step?: number; /** Picture of the first room of the sample studio. */ room?: TexImageSource | null; /** Confirmed wishes for this quarter. */ wishes?: number | null; /** Goes on in front of this studio. */ from?: string | null; onStatus(status: Status): void; onArrive(): void; onLost(): void };
/** Down one street of the Kreis 4 to the Helvetiaplatz, in LV95 metres without the first digits. */
const CORNERS: [number, number][] = [[369, 668], [340, 698], [304.5, 735], [268, 768], [236, 797], [214, 813], [196, 824]];
const REACHABLE = 4.2, REACH = 52, MOST = 20, NEAR = 10;
/** One block on each side of the street, before and after the crossing: which piece of the way it lies next to, and on which side. */
const BLOCKS: [number, 1 | -1][] = [[45, 1], [45, -1], [128, 1], [128, -1]];

/** A walk through one real street. Owns the canvas; the page around it only passes on what fingers and keys do. */
export class StreetWalk {
  private readonly renderer: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly camera = new THREE.PerspectiveCamera(50, 1, .1, 900); private readonly picture: Picture;
  private readonly world: World; private readonly way: Way; private readonly figure: Figure; private readonly blocks: Block[]; private readonly friend = new THREE.Group(); private readonly bike: Bike; private readonly rack: BikeRack; private readonly cars: Cars; private readonly crowd: Crowd; private readonly studios: StudioFront[]; private readonly begin: number; private readonly patches = new Patches(MOST + 24); private readonly pace: Pace; private readonly trash: { dispose(): void }[] = [];
  private frame = 0; private last = 0; private told = 0; private speed = 0; private heading: number; private looking: number; private tilt = .06; private touched = -10; private clock = 0; private light = 1; private arrived = false; private follow = false; private edge = false; private distance = 3.4; private yaw = 0; private lean = 0; private roll = 0; private taken = -1; private wide = 0; private tenth = -1; private readonly me: Hindrance = { x: 0, z: 0, r: .35 };
  private readonly stick = { x: 0, y: 0 }; place: Spot;

  constructor(private readonly canvas: HTMLCanvasElement, street: Street, private readonly options: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
    canvas.addEventListener("webglcontextlost", this.lost);
    const { renderer, scene } = this; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
    this.pace = new Pace(options.step ?? (options.touch ? 1 : 2), options.step !== undefined); this.world = new World(street);
    const to = ([x, y]: [number, number]): Spot => ({ x: x - street.centre[0], z: -y - street.centre[1] }), corners = CORNERS.map(to); this.way = keepRight(this.world, corners, 152, 1.45);
    const crisp = renderer.capabilities.getMaxAnisotropy(), facades = drawFacades(options.touch ? 384 : 512, Math.min(crisp, options.touch ? 4 : 8)), noise = drawNoise(); this.trash.push(facades.colour, facades.matter, facades.rooms, noise);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial()); dome.frustumCulled = false; dome.renderOrder = -1;
    const only = new THREE.Scene(); only.add(dome); const maker = new THREE.PMREMGenerator(renderer), around = maker.fromScene(only, .02); maker.dispose(); scene.environment = around.texture; scene.environmentIntensity = .5; scene.add(dome); this.trash.push(around, dome.geometry, dome.material);

    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(street.house.position, 3, true)); g.setAttribute("face", new THREE.BufferAttribute(street.house.face, 4, true)); g.setAttribute("wall", new THREE.BufferAttribute(street.house.wall, 4, true));
    const houses = new THREE.Mesh(g, houseMaterial(facades, noise)); houses.scale.setScalar(327.67); houses.castShadow = houses.receiveShadow = true; scene.add(houses); this.trash.push(g, houses.material);

    const area = new THREE.DataTexture(street.area, street.size * 2, street.size * 2, THREE.RGBAFormat); area.magFilter = area.minFilter = THREE.LinearFilter; area.needsUpdate = true;
    const land = this.land(street), ground = new THREE.Mesh(land, groundMaterial(area, noise, street.size)); ground.receiveShadow = true; scene.add(ground); this.trash.push(area, land, ground.material);

    const line = threadMaterial(); this.trash.push(line); this.studios = PLACES.map(p => new StudioFront(this.world, this.way, p, [to(p.wall[0]), to(p.wall[1])], options.room ?? null, line)); for (const s of this.studios) { scene.add(s.group); this.trash.push(s); }
    const props = buildProps(this.world, this.way, this.studios.map(s => s.at)); scene.add(props.group); this.blocks = props.blocks; this.trash.push(props); this.thread(line); this.crossing(to([229.5, 805]), .8);
    const [lanes, walks] = this.loops(); this.cars = new Cars(this.world, street.cars, props.cars, lanes); this.crowd = new Crowd(this.world, street, walks, MOST, this.way.at(20)); const lit = (p: Spot) => { const y = this.world.height(p.x, p.z); return { sun: this.world.sunny(p.x, y + .8, p.z) ? 1 : 0, slope: (this.world.height(p.x - SUN[0] * 6, p.z - SUN[2] * 6) - y) / 6 }; };
    this.rack = new BikeRack(this.world, props.stands, lit); this.figure = new Figure(street.walker, street.folk[6]); this.bike = new Bike(this.figure.cast); this.figure.group.add(this.bike.group); scene.add(this.cars.group, this.crowd.group, this.rack.group, this.figure.group, this.patches.mesh); this.trash.push(this.cars, this.crowd, this.rack, this.figure, this.bike, this.patches); this.sunlight(corners);
    this.picture = new Picture(renderer, noise, new THREE.Vector3(...SUN)); this.trash.push(this.picture);
    this.begin = Math.max(2, (this.studios.find(s => s.place.id === options.from)?.at ?? 0) - 5); this.place = this.way.at(this.begin); const ahead = this.way.at(this.begin + 6); this.heading = this.looking = Math.atan2(ahead.x - this.place.x, ahead.z - this.place.z); this.looking += this.glance(); this.resize(); this.move(0);
  }

  /** Ways around the four blocks along the street: one in the lane for cars, one on the pavement. */
  private loops(): [{ loop: Loop; at: number }[], Loop[]] {
    const lanes: { loop: Loop; at: number }[] = [], walks: Loop[] = [];
    for (const [t, side] of BLOCKS) {
      const a = this.way.at(t), b = this.way.at(t + 1), l = Math.hypot(b.x - a.x, b.z - a.z), at = (o: number) => ({ x: a.x - (b.z - a.z) / l * o * side, z: a.z + (b.x - a.x) / l * o * side }); let o = 0; while (o < 14 && this.world.kerb(at(o).x, at(o).z) > -1.2) o += .1;
      const walk = around(this.world, at(o), -1.45), lane = around(this.world, at(o), side > 0 ? 3.05 : 3.55); if (walk) walks.push(walk); if (lane) { const here = lane.nearest(at(0)).at; for (const back of t < 90 ? (side > 0 ? [82, 190] : [30, 150, 260]) : side > 0 ? [60, 230] : [90, 260]) if (back < lane.length - 12) lanes.push({ loop: lane, at: here - back }); }
    }
    return [lanes, walks];
  }
  /** The ground follows the terrain; around the street it is fine enough to show the kerb. */
  private land(street: Street) {
    const steps = 128, plane = new THREE.PlaneGeometry(street.size, street.size, steps, steps).rotateX(-Math.PI / 2), p = plane.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.world.height(p.getX(i), p.getZ(i)) - this.world.pavement(p.getX(i), p.getZ(i)) * .1); plane.computeVertexNormals(); return plane;
  }
  private sunlight(corners: Spot[]) {
    const light = new THREE.DirectionalLight(0xffab60, 11), xs = corners.map(c => c.x), zs = corners.map(c => c.z), mid = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, 12, (Math.min(...zs) + Math.max(...zs)) / 2), sun = new THREE.Vector3(...SUN);
    light.position.copy(mid).addScaledVector(sun, 330); light.target.position.copy(mid); light.castShadow = true; const s = light.shadow, edge = this.options.touch ? 2048 : 4096; s.mapSize.set(edge, edge); Object.assign(s.camera, { left: -78, right: 78, top: 46, bottom: -44, near: 1, far: 720 }); s.bias = -.0004; s.normalBias = .12; s.radius = 2.5;
    this.scene.add(light, light.target); this.renderer.shadowMap.needsUpdate = true; this.trash.push(light);
  }
  /** The green thread leads the way; the little friend from the films waits at its end. */
  private thread(glow: THREE.Material) {
    const points: THREE.Vector3[] = []; for (let t = 4; t <= this.way.length - 1; t += 1) { const a = this.way.at(t), b = this.way.at(t - 1), o = .5 + .9 * Math.max(0, 1 - (this.way.length - t) / 7), p = { x: a.x - (a.z - b.z) * o, z: a.z + (a.x - b.x) * o }; points.push(new THREE.Vector3(p.x, this.world.height(p.x, p.z) + .05, p.z)); }
    const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, .042, 8), thread = new THREE.Mesh(line, glow); thread.receiveShadow = true; this.scene.add(thread);
    const ball = new THREE.SphereGeometry(.42, 40, 28), skin = new THREE.MeshPhysicalMaterial({ color: 0x35df89, roughness: .38, clearcoat: .6, clearcoatRoughness: .3, emissive: 0x0b6b40, emissiveIntensity: .35 }), white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .3, emissive: 0xffffff, emissiveIntensity: .25 }), black = new THREE.MeshStandardMaterial({ color: 0x141b17, roughness: .2 });
    const eye = new THREE.Mesh(ball, white), pupil = new THREE.Mesh(ball, black); eye.scale.setScalar(.40); eye.position.set(0, .10, .31); pupil.scale.setScalar(.21); pupil.position.set(0, .11, .425); this.friend.add(new THREE.Mesh(ball, skin), eye, pupil);
    const last = this.way.at(this.way.length), before = this.way.at(this.way.length - 1), end = { x: last.x - (last.z - before.z) * 1.4, z: last.z + (last.x - before.x) * 1.4 }; this.friend.position.set(end.x, this.world.height(end.x, end.z) + .42, end.z); this.scene.add(this.friend);
    const wishes = this.options.wishes ?? 0; if (wishes >= MIN_WISHES) { const ahead = 11, column = new WishColumn(this.world, { x: end.x + (last.x - before.x) * ahead, z: end.z + (last.z - before.z) * ahead }, wishes, QUARTER.name); this.scene.add(column.group); this.trash.push(column); } this.trash.push(line, ball, skin, white, black);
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
  again() { this.leave(); this.rack.tidy(); this.place = this.way.at(2); this.rack.place(-1, this.place); const ahead = this.way.at(8); this.heading = this.looking = Math.atan2(ahead.x - this.place.x, ahead.z - this.place.z); this.arrived = false; this.speed = 0; }
  /** Gets on the bicycle next to you, or off the one you ride. */
  mount() {
    if (this.taken >= 0) return this.leave();
    this.taken = this.rack.near(this.place, REACHABLE); if (this.taken < 0) return; const s = this.rack.stands[this.taken];
    this.heading = s.turn; this.place = { x: s.x, z: s.z }; this.yaw = 0; this.speed = 0; this.bike.group.visible = true; this.rack.place(this.taken, this.place);
  }
  /** The bicycle goes to the kerb, so it is in nobody's way. */
  private leave() {
    if (this.taken < 0) return; const s = this.rack.stands[this.taken], { world } = this; let { x, z } = this.place;
    for (let i = 0; i < 90 && world.kerb(x, z) > -.42; i++) { const a = world.kerb(x + .4, z) - world.kerb(x - .4, z), b = world.kerb(x, z + .4) - world.kerb(x, z - .4), l = Math.hypot(a, b) || 1; x -= a / l * .1; z -= b / l * .1; }
    Object.assign(s, { x, z, turn: this.heading }); this.place = world.walk({ x, z }, Math.cos(this.heading) * .7, -Math.sin(this.heading) * .7); this.taken = -1; this.speed = Math.min(this.speed, 1.2); this.yaw = 0; this.bike.group.visible = false; this.rack.place(-1, this.place);
  }
  /** Puts the walker somewhere on the way. For pictures and tests. */
  jump(metres: number, back = 0) { const a = this.way.at(metres), b = this.way.at(metres + 3); this.place = a; this.heading = Math.atan2(b.x - a.x, b.z - a.z); this.looking = this.heading + back; this.touched = this.clock + 1e6; this.distance = 3.4; }
  step(dt: number) { this.clock += dt; this.move(dt); this.picture.draw(this.scene, this.camera); }

  private move(dt: number) {
    const { stick, world } = this, rides = this.taken >= 0; let wanted = 0, aim = this.heading; const near = this.way.nearest(this.place), left = this.way.length - near.at, ease = (k: number) => 1 - Math.exp(-dt * k);
    if (this.follow) { const goal = this.way.at(near.at + (rides ? 2.6 + this.speed * .7 : 3.2)); aim = Math.atan2(goal.x - this.place.x, goal.z - this.place.z); wanted = left < 2.4 ? 0 : rides ? Math.min(this.studios.some(s => Math.abs(s.at - near.at - 2) < 12) ? 2.9 : 5.2, Math.sqrt(2 * 1.1 * left)) : 1.75; }
    else { const push = Math.min(1, Math.hypot(stick.x, stick.y)); if (push > .12) { aim = this.looking - Math.atan2(stick.x, stick.y); wanted = rides ? (push > .92 ? TOP : push * 5.8) : push > .92 ? 4.1 : push * 2; } }
    const turn = angle(this.heading, aim); let bar = 0;
    if (rides) { const next: Ride = ride({ speed: this.speed, heading: this.heading, yaw: this.yaw }, aim, wanted, dt), l = leaning(next); this.speed = next.speed; this.heading = next.heading; this.yaw = next.yaw; bar = l.bar; this.lean += (l.lean + (this.speed < .4 ? .07 : 0) - this.lean) * ease(7); }
    else { this.speed += (wanted - this.speed) * ease(wanted > this.speed ? 4 : 8); this.heading += turn * ease(7); this.lean *= 1 - ease(9); }
    const from = this.place, length = this.speed * dt * (rides ? 1 : Math.max(.25, Math.cos(turn))); let next = world.walk(from, Math.sin(this.heading) * length, Math.cos(this.heading) * length);
    const body = rides ? .42 : .34, bump = (list: readonly Hindrance[]) => { for (const b of list) { const dx = next.x - b.x, dz = next.z - b.z, d = Math.hypot(dx, dz), min = b.r + body; if (d < min && d > 1e-4) next = { x: b.x + dx / d * min, z: b.z + dz / d * min }; } };
    bump(this.blocks); bump(this.cars.bodies); bump(this.crowd.bodies); if (world.room(next.x, next.z) < .3) next = world.walk(next, 0, 0);
    const off = this.way.nearest(next); this.edge = off.off > REACH; if (this.edge && off.off > near.off) next = from; this.place = next;
    const real = dt ? Math.hypot(next.x - from.x, next.z - from.z) / dt : 0; if (dt && real < this.speed * .5) this.speed += (real - this.speed) * ease(10);
    const y = world.height(next.x, next.z), group = this.figure.group, up = rides ? Math.atan((world.height(next.x + Math.sin(this.heading) * .55, next.z + Math.cos(this.heading) * .55) - world.height(next.x - Math.sin(this.heading) * .55, next.z - Math.cos(this.heading) * .55)) / 1.1) : 0; this.roll += (up - this.roll) * ease(12);
    group.position.set(next.x, dt ? group.position.y + (y - group.position.y) * ease(16) : y, next.z); group.rotation.set(-this.roll, this.heading, -this.lean); Object.assign(this.me, next, { r: rides ? .45 : .35 });
    this.light += ((this.world.sunny(next.x, y + 1, next.z) ? 1 : 0) - this.light) * (dt ? ease(5) : 1);
    const seat = rides ? this.bike.update(dt, this.speed, bar, wanted > .3 && this.speed < wanted + .4) : null; this.figure.update(dt, this.speed, turn, this.light, (world.height(next.x - SUN[0] * 8, next.z - SUN[2] * 8) - y) / 8, seat);
    this.patches.clear(); this.patches.add(next.x, y, next.z, this.heading, rides ? .3 : .46, rides ? .95 : .46); this.rack.patches(this.patches, this.taken); const s = Math.sin(this.looking), c = Math.cos(this.looking), look = { x: s, z: c }; this.cars.update(dt, [this.me], this.camera.position, look, this.patches);
    if (this.tenth !== (this.tenth = Math.floor(this.clock * 2))) this.rack.place(this.taken, next); this.crowd.update(dt, QUALITIES[this.pace.step].people, this.me, this.camera.position, look, this.patches); this.patches.done();
    if (this.clock - this.touched > 1.4 && this.speed > .4) { const d = angle(this.looking, this.heading + (this.follow ? this.glance() : 0)); this.looking += d * ease((rides ? 2.2 : this.follow ? 1.6 : 1.1) * Math.max(0, Math.cos(d / 2))); this.tilt += ((rides ? .10 : .06) - this.tilt) * ease(.8); }
    if (!this.options.calm) { this.friend.position.y += (this.world.height(this.friend.position.x, this.friend.position.z) + .42 + Math.abs(Math.sin(this.clock * 2.6)) * .16 - this.friend.position.y); }
    this.friend.rotation.y = Math.atan2(next.x - this.friend.position.x, next.z - this.friend.position.z);
    this.view(dt, y);
    if (!this.arrived && Math.hypot(next.x - this.friend.position.x, next.z - this.friend.position.z) < (rides ? 4 : 3.2)) { this.arrived = true; this.follow = false; this.options.onArrive(); }
  }
  /** The camera stands behind the left shoulder, on the side of the road, and comes closer when a wall is in the way. */
  private view(dt: number, y: number) {
    this.wide += ((this.taken >= 0 ? 1 : 0) - this.wide) * (dt ? 1 - Math.exp(-dt * 2.4) : 1);
    const s = Math.sin(this.looking), c = Math.cos(this.looking), up = Math.cos(this.tilt), side = -.46 + .1 * this.wide, px = this.place.x - c * side, pz = this.place.z + s * side, want = (this.camera.aspect < 1 ? 3.9 : 3.3) + this.wide * (1.1 + this.speed * .09); let free = want;
    for (let t = .6; t <= want; t += .2) if (this.world.room(px - s * t * up, pz - c * t * up) < .38) { free = Math.max(.7, t - .2); break; }
    this.distance += (free - this.distance) * (free < this.distance || !dt ? 1 : 1 - Math.exp(-dt * 3)); const d = this.distance * up, x = px - s * d, z = pz - c * d;
    this.camera.position.set(x, Math.max(this.world.height(x, z) + .3, y + 1.52 + .22 * this.wide + Math.sin(this.tilt) * this.distance), z); this.camera.lookAt(px + s * 6, y + 1.62 - .1 * this.wide - Math.sin(this.tilt) * 6, pz + c * 6); this.camera.updateMatrixWorld();
  }
  resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), q = QUALITIES[this.pace.step], ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(q.pixels / (w * h))); this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 62 : 50; this.camera.updateProjectionMatrix(); this.picture.setup(this.canvas.width, this.canvas.height, q);
  }
  report(): Report | null {
    const r = this.pace.report(), gl = this.renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info"); return r && { ...r, size: `${this.canvas.width} × ${this.canvas.height}`, graphics: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) };
  }
  /** The studio whose door is close by. */
  private studio() { return this.studios.find(s => Math.hypot(s.door.x - this.place.x, s.door.z - this.place.z) < NEAR) ?? null; }
  /** Following the thread, one looks over at a studio while going past it: how far away from straight ahead. */
  private glance() {
    let turn = 0; for (const s of this.studios) { const x = s.door.x - this.place.x, z = s.door.z - this.place.z, d = angle(this.heading, Math.atan2(x, z)); turn += Math.sign(d) * Math.min(Math.abs(d), this.camera.aspect < 1 ? .62 : .4) * (1 - THREE.MathUtils.smoothstep(Math.hypot(x, z), 9, 20)) * (1 - THREE.MathUtils.smoothstep(Math.abs(d), .9, 1.7)); }
    return turn;
  }
  private tell(now: number) { if (now - this.told < 500) return; this.told = now; this.options.onStatus({ left: Math.max(0, Math.round(this.way.length - this.way.nearest(this.place).at)), follow: this.follow, edge: this.edge, bike: this.taken >= 0 ? "on" : this.rack.near(this.place, REACHABLE) >= 0 ? "near" : null, speed: this.speed, studio: this.studio()?.place.id ?? null, report: this.report() }); }
  private readonly lost = (event: Event) => { event.preventDefault(); this.stop(); this.options.onLost(); };
  dispose() { this.stop(); this.canvas.removeEventListener("webglcontextlost", this.lost); this.trash.forEach(t => t.dispose()); this.renderer.dispose(); }
}
