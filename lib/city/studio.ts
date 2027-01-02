import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { patch, swap } from "./materials";
import type { Place } from "./places";
import type { Spot, Way, World } from "./world";
/** Adds light without touching the alpha channel, where the ground keeps how wet it is. */
export const addLight = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const LIME = "#35df89", HIGH = 4, SILL = .16, HEAD = 3.08, GLASS = .16, DOOR = 2.3;
/** The font of the headings, if the page has one. */
const face = () => getComputedStyle(document.body).getPropertyValue("--ui-display").trim() || "system-ui, sans-serif";
function drawing(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h; const c = canvas.getContext("2d"); if (!c) throw new Error("no 2d canvas"); draw(c);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const shining = (map: THREE.Texture, strength: number) => new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, envMapIntensity: 0, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: strength });
/** A bright line of the thread. */
export const threadMaterial = () => new THREE.MeshStandardMaterial({ color: 0x1fae66, roughness: .45, emissive: 0x19d67a, emissiveIntensity: .9 });

/** Behind the glass lies the first room of the 360° tour, seen through a box so near and far shift against each other. */
function roomMaterial(room: THREE.Texture, wide: number) {
  return patch(new THREE.MeshStandardMaterial({ color: 0x000000, roughness: .08 }), "studio", { room: { value: room } }, shader => {
    shader.vertexShader = swap(shader.vertexShader, [["#include <common>", "#include <common>\nvarying vec3 vHere, vEye;"], ["#include <begin_vertex>", "#include <begin_vertex>\nvHere = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;"]]);
    shader.fragmentShader = swap(shader.fragmentShader, [
      ["#include <common>", "#include <common>\nuniform sampler2D room; varying vec3 vHere, vEye;"],
      ["#include <roughnessmap_fragment>", `bool open = abs(vHere.x - ${(wide / 2).toFixed(2)}) < ${(DOOR / 2).toFixed(2)}; float roughnessFactor = open ? 1. : roughness;`],
      ["#include <emissivemap_fragment>", /* glsl */`
vec3 way = normalize(vHere - vEye); way.z = min(way.z, -.02); vec3 at = vec3(vHere.x - ${(wide / 2).toFixed(2)}, vHere.y - .1, 0.), size = vec3(${(wide / 2 + 3).toFixed(2)}, 3.5, 11.);
vec3 far = vec3(((way.x > 0. ? size.x : -size.x) - at.x) / way.x, ((way.y > 0. ? size.y : 0.) - at.y) / way.y, size.z / -way.z); vec3 hit = at + way * min(min(far.x, far.y), far.z), see = normalize(hit - vec3(0., 1.62, 2.2));
vec2 uv = vec2(.5 + atan(see.x, -see.z) / 6.28319, .5 + asin(see.y) / 3.14159); vec3 inside = texture2D(room, uv).rgb;
totalEmissiveRadiance = inside * inside * (open ? 1.5 : 1.25) + inside * .12;`],
    ]);
  });
}

/** The front of one studio: glass with a real room behind it, a sign over the whole width, a round sign towards the street, light on the pavement and the thread to the door. */
export class StudioFront {
  readonly group = new THREE.Group(); /** In front of the door. */ readonly door: Spot; /** How far along the way that is. */ readonly at: number;
  private readonly trash: { dispose(): void }[] = [];
  constructor(world: World, way: Way, readonly place: Place, ends: [Spot, Spot], room: TexImageSource | null, thread: THREE.Material) {
    const [a, b] = ends, l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, { wide } = place, front = new THREE.Group();
    /** From the wall to the street: x along it, z away from it. */
    const spot = (x: number, z: number): Spot => ({ x: a.x + dx * x - dz * z, z: a.z + dz * x + dx * z });
    this.door = spot(wide / 2, 1.3); this.at = way.nearest(this.door).at; const foot = world.height(this.door.x, this.door.z); front.position.set(a.x, foot, a.z); front.rotation.y = Math.atan2(-dz, dx); this.group.add(front);
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], casts = false) => { const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = casts; mesh.receiveShadow = casts; front.add(mesh); this.trash.push(geometry, ...[material].flat()); return mesh; };
    const bar = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const left = (wide - DOOR) / 2, right = (wide + DOOR) / 2, bars = [bar(0, wide, HEAD, HIGH, 0, .42), bar(0, left, -.5, SILL, 0, .26), bar(right, wide, -.5, SILL, 0, .26), bar(left, right, -.5, .03, 0, .3), ...[[0, .2], [left - .09, left], [right, right + .09], [wide - .2, wide], [left / 2, left / 2 + .06], [right + left / 2, right + left / 2 + .06]].map(([x0, x1]) => bar(x0, x1, SILL - .2, HEAD, 0, .24))];
    add(mergeGeometries(bars), new THREE.MeshStandardMaterial({ color: 0x13241b, roughness: .42, metalness: .35 }), true); bars.forEach(g => g.dispose());
    add(bar(.3, wide - .3, HEAD - .035, HEAD - .005, .06, .36), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xf2fff6, emissiveIntensity: 3 }));

    const picture = room ? new THREE.Texture(room as HTMLImageElement) : drawing(8, 4, c => { c.fillStyle = "#b9c9bd"; c.fillRect(0, 0, 8, 4); }); picture.colorSpace = THREE.SRGBColorSpace; picture.wrapS = THREE.RepeatWrapping; picture.anisotropy = 4; picture.needsUpdate = true;
    add(new THREE.PlaneGeometry(wide - .2, HEAD).translate(wide / 2, HEAD / 2, GLASS), roomMaterial(picture, wide));
    const sign = drawing(2048, 170, c => { c.fillStyle = "#0b1610"; c.fillRect(0, 0, 2048, 170); c.fillStyle = LIME; c.textBaseline = "middle"; c.font = `740 112px ${face()}`; c.letterSpacing = "2px"; c.fillText(place.name, 70, 92); const after = 70 + c.measureText(place.name).width + 46; c.fillStyle = "#f2fff6"; c.font = `600 60px ${face()}`; c.letterSpacing = "0px"; c.fillText(place.tag, after, 100); });
    add(new THREE.PlaneGeometry(wide, HIGH - HEAD).translate(wide / 2, (HIGH + HEAD) / 2, .425), shining(sign, 1.9));
    const badge = drawing(256, 256, c => { c.fillStyle = LIME; c.fillRect(0, 0, 256, 256); c.fillStyle = "#0b1610"; for (const [x, y, w, h] of [[76, 118, 104, 20], [52, 72, 26, 112], [178, 72, 26, 112], [30, 94, 18, 68], [208, 94, 18, 68]]) { c.beginPath(); c.roundRect(y, x, h, w, 7); c.fill(); } });
    const edge = new THREE.MeshStandardMaterial({ color: 0x13241b, roughness: .4, metalness: .4 }), lit = shining(badge, 1.5); this.trash.push(sign, badge, picture);
    // the drawing stands upright on both sides of the disc
    const disc = new THREE.CylinderGeometry(.52, .52, .13, 48).rotateY(Math.PI / 2).rotateZ(Math.PI / 2); add(disc, [edge, lit, lit], true).position.set(wide - .1, 2.72, 1.05); add(bar(wide - .13, wide - .07, 2.69, 2.75, .2, .56), edge, true);

    const glow = new THREE.PlaneGeometry(wide + 3, 4.4, 14, 8).rotateX(-Math.PI / 2).translate(wide / 2, 0, 2.2), p = glow.attributes.position; for (let i = 0; i < p.count; i++) { const s = spot(p.getX(i), p.getZ(i)); p.setY(i, world.height(s.x, s.z) - foot + .03); }
    add(glow, new THREE.ShaderMaterial({ ...addLight, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, vertexShader: "varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 q; void main() { float side = smoothstep(0., .2, q.x) * smoothstep(1., .8, q.x), away = q.y; gl_FragColor = vec4(.62, .80, .70, side * away * away * .30); }" })).renderOrder = 1;
    this.lead(world, way, spot(wide / 2, 2.2), spot(wide / 2, .12), thread);
  }
  /** A second thread leaves the first one a few steps earlier and goes in at the door. */
  private lead(world: World, way: Way, before: Spot, inside: Spot, material: THREE.Material) {
    const beside = (t: number) => { const a = way.at(t), b = way.at(t - 1); return { x: a.x - (a.z - b.z) * .5, z: a.z + (a.x - b.x) * .5 }; }, curve = new THREE.CatmullRomCurve3([beside(this.at - 8), beside(this.at - 5.5), before, inside].map(s => new THREE.Vector3(s.x, 0, s.z)));
    const points = curve.getSpacedPoints(26).map(s => new THREE.Vector3(s.x, world.height(s.x, s.z) + .05, s.z)), tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 60, .036, 8); this.group.add(new THREE.Mesh(tube, material)); this.trash.push(tube);
  }
  dispose() { this.trash.forEach(t => t.dispose()); }
}

/** A column of light on the square: so many people want a studio in this quarter. */
export class WishColumn {
  readonly group = new THREE.Group(); private readonly trash: { dispose(): void }[] = [];
  constructor(world: World, at: Spot, wishes: number, quarter: string) {
    const beam = new THREE.CylinderGeometry(.75, .75, 34, 40, 1, true).translate(0, 17, 0), light = new THREE.ShaderMaterial({ ...addLight, vertexShader: "varying float up; varying vec3 n, e; void main() { up = uv.y; vec4 m = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; e = -m.xyz; gl_Position = projectionMatrix * m; }", fragmentShader: "varying float up; varying vec3 n, e; void main() { float core = pow(abs(dot(normalize(n), normalize(e))), 2.2); gl_FragColor = vec4(.12, 1., .48, core * pow(1. - up, 1.6) * smoothstep(0., .03, up) * .8); }" });
    const label = drawing(1024, 384, c => { c.textAlign = "center"; c.shadowColor = "rgba(8,20,13,.85)"; c.shadowBlur = 26; c.fillStyle = "#fff"; c.font = `740 200px ${face()}`; c.fillText(String(wishes), 512, 190); c.font = `640 76px ${face()}`; c.fillText(`Wünsche im ${quarter}`, 512, 310); }), text = new THREE.SpriteMaterial({ map: label, depthWrite: false, ...{ blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } });
    text.color.setScalar(2.2); const sprite = new THREE.Sprite(text); sprite.scale.set(6.4, 2.4, 1); sprite.position.y = 5.2; sprite.renderOrder = 3; const mesh = new THREE.Mesh(beam, light); mesh.renderOrder = 2; this.group.add(mesh, sprite); this.group.position.set(at.x, world.height(at.x, at.z), at.z); this.trash.push(beam, light, label, text);
  }
  dispose() { this.trash.forEach(t => t.dispose()); }
}
