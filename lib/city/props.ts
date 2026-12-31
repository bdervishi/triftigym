import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Way, World } from "./world";
/** Everything that stands in the street but is not in the data of the houses: trees, lamps, parked cars. All invented. */
export type Block = { x: number; z: number; r: number };
const chance = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const UP = new THREE.Vector3(0, 1, 0);

function bareTree(r: () => number) {
  const parts: THREE.BufferGeometry[] = [];
  const branch = (from: THREE.Vector3, dir: THREE.Vector3, length: number, thick: number, n: number) => {
    const to = from.clone().addScaledVector(dir, length), part = new THREE.CylinderGeometry(thick * .68, thick, length * 1.03, n > 4 ? 8 : n > 2 ? 5 : 3, 1, true), turn = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    part.applyQuaternion(turn); part.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2); part.deleteAttribute("uv"); parts.push(part); if (!n) return;
    for (let i = 0, k = n > 4 ? 4 : n > 2 ? 3 : 2; i < k; i++) { const a = i * 2.4 + r() * 2, s = .40 + r() * .36, next = new THREE.Vector3(Math.cos(a) * s, 1 - .3 * s, Math.sin(a) * s).applyQuaternion(turn); next.y += .12; branch(to, next.normalize(), length * (.62 + r() * .2), thick * .61, n - 1); }
  };
  branch(new THREE.Vector3(0, -.1, 0), new THREE.Vector3(.03, 1, .02).normalize(), 2.8, .15, 5); const all = mergeGeometries(parts); parts.forEach(p => p.dispose()); return all;
}
/** Side view of a small car, pushed out to its width and rounded at the edges. */
const slice = (points: [number, number][], width: number, round: number) => { const s = new THREE.Shape(points.map(p => new THREE.Vector2(...p))), g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * round, bevelEnabled: true, bevelThickness: round, bevelSize: round, bevelSegments: 3, steps: 1, curveSegments: 6 }).translate(0, 0, round - width / 2); g.deleteAttribute("uv"); return g; };
function carParts() {
  const arch = (cx: number): [number, number][] => Array.from({ length: 7 }, (_, i) => { const a = Math.PI * (1 - i / 6); return [cx + Math.cos(a) * .40, .30 + Math.sin(a) * .40]; });
  const body = slice([[-1.98, .30], ...arch(-1.27), ...arch(1.27), [1.98, .32], [2.04, .56], [1.90, .76], [1.12, .90], [-1.70, .95], [-2.00, .88], [-2.06, .58]], 1.78, .07);
  const cabin = slice([[-1.72, .92], [-1.42, 1.32], [-1.05, 1.42], [.10, 1.42], [.46, 1.31], [1.10, .90]], 1.50, .10), roof = slice([[-1.34, 1.42], [-1.02, 1.48], [.08, 1.48], [.34, 1.42]], 1.34, .05);
  const at = (g: () => THREE.BufferGeometry) => mergeGeometries([[-1.27, .77], [-1.27, -.77], [1.27, .77], [1.27, -.77]].map(([x, z]) => { const w = g().rotateX(Math.PI / 2).translate(x, .32, z + Math.sign(z) * .02); w.deleteAttribute("uv"); return w; }));
  const wheels = at(() => new THREE.CylinderGeometry(.32, .32, .21, 20)), rims = at(() => new THREE.CylinderGeometry(.18, .18, .222, 14)), lights = mergeGeometries([.62, -.62].map(z => { const b = new THREE.BoxGeometry(.05, .11, .34).translate(-2.09, .72, z); b.deleteAttribute("uv"); return b; }));
  return { paint: mergeGeometries([body, roof]), glass: cabin, wheels, rims, lights };
}
const PAINT = [0x3a3d40, 0x0e1114, 0x7c7b76, 0x12293c, 0x4a1210, 0x1d2a20, 0x8d8a82];

export function buildProps(world: World, way: Way) {
  const group = new THREE.Group(), blocks: Block[] = [], r = chance(2026), dummy = new THREE.Object3D(), trash: { dispose(): void }[] = [];
  const many = (geometry: THREE.BufferGeometry, material: THREE.Material, places: { x: number; z: number; turn: number; size?: number; colour?: number }[]) => {
    if (!places.length) return; const mesh = new THREE.InstancedMesh(geometry, material, places.length); trash.push(geometry, material, mesh);
    places.forEach((p, i) => { dummy.position.set(p.x, world.height(p.x, p.z), p.z); dummy.rotation.y = p.turn; dummy.scale.setScalar(p.size ?? 1); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (p.colour !== undefined) mesh.setColorAt(i, new THREE.Color(p.colour)); });
    mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  };
  /** Goes sideways from the way until the kerb is as far away as wanted. */
  const beside = (at: number, side: number, wanted: number) => {
    const a = way.at(at), b = way.at(at + 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
    for (let o = 0; o < 9; o += .1) { const x = a.x - dz * o * side, z = a.z + dx * o * side; if (world.kerb(x, z) <= wanted) return { x, z, dx, dz, o }; } return null;
  };
  const cars: { x: number; z: number; turn: number; colour: number }[] = [], trees: { x: number; z: number; turn: number; size: number }[][] = [[], []], lamps: { x: number; z: number; turn: number }[] = [];
  for (let t = 13; t < way.length - 45; t += 5.5 + r()) { const p = beside(t, -1, 1.08); if (!p || p.o < 1.3 || r() < .2 || [-2.2, 2.2].some(k => Math.abs(world.kerb(p.x + p.dx * k, p.z + p.dz * k) - 1.08) > .3)) continue; cars.push({ x: p.x, z: p.z, turn: Math.atan2(-p.dz, p.dx) + (r() - .5) * .03, colour: PAINT[Math.floor(r() * PAINT.length)] }); for (const k of [-1.35, 0, 1.35]) blocks.push({ x: p.x + p.dx * k, z: p.z + p.dz * k, r: 1.02 }); }
  const plant = (x: number, z: number) => { trees[trees[0].length > trees[1].length ? 1 : 0].push({ x, z, turn: r() * 6, size: .9 + r() * .3 }); blocks.push({ x, z, r: .28 }); };
  for (let t = 9; t < way.length - 40; t += 16) { const p = beside(t, 1, -.55); if (p && p.o > 2 && world.room(p.x, p.z) > 1.6) plant(p.x, p.z); }
  const end = way.at(way.length); for (let i = 0; i < 90 && trees[0].length + trees[1].length < 19; i++) { const x = end.x - 34 + r() * 70, z = end.z - 40 + r() * 60; if (world.kerb(x, z) < -1 && world.room(x, z) > 3 && way.nearest({ x, z }).off > 3 && !blocks.some(b => Math.hypot(b.x - x, b.z - z) < 7)) plant(x, z); }
  for (let t = 5; t < way.length; t += 29) { const p = beside(t, -1, -.35); if (p && p.o > 2) { lamps.push({ x: p.x, z: p.z, turn: Math.atan2(-p.dx, -p.dz) }); blocks.push({ x: p.x, z: p.z, r: .2 }); } }
  const bark = new THREE.MeshStandardMaterial({ color: 0x2b231d, roughness: .95 }); trees.forEach(list => many(bareTree(r), bark, list));
  const pole = [new THREE.CylinderGeometry(.05, .085, 6.4, 10).translate(0, 3.2, 0), new THREE.CylinderGeometry(.035, .035, 1.5, 6).rotateZ(Math.PI / 2).translate(.7, 6.35, 0), new THREE.BoxGeometry(.62, .09, .2).translate(1.5, 6.33, 0)]; many(mergeGeometries(pole), new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: .5, metalness: .7 }), lamps);
  const car = carParts(), plain = cars.map(({ x, z, turn }) => ({ x, z, turn }));
  many(car.paint, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .4, metalness: .35, clearcoat: 1, clearcoatRoughness: .08 }), cars); many(car.glass, new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: .06, metalness: .2 }), plain);
  many(car.wheels, new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: .9 }), plain); many(car.rims, new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: .35, metalness: .9 }), plain); many(car.lights, new THREE.MeshStandardMaterial({ color: 0x300404, emissive: 0xff1a08, emissiveIntensity: .7, roughness: .3 }), plain);
  return { group, blocks, dispose: () => trash.forEach(t => t.dispose()) };
}
