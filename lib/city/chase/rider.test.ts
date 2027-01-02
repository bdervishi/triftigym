import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { expect, it } from "vitest";
import * as THREE from "three";
import { Bike } from "../bike";
import { Cars } from "../cars";
import { CORNERS, streetLoops } from "../course";
import { readStreet } from "../pack";
import { buildProps } from "../props";
import type { Seat } from "../rig";
import { newCast, Patches } from "../shade";
import { keepRight, World } from "../world";
import { Chase, type Stage } from "./chase";

const raw = gunzipSync(readFileSync("public/stadt/strasse-2.bin")), street = readStreet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer), world = new World(street);
const way = keepRight(world, CORNERS.map(([x, y]) => ({ x: x - street.centre[0], z: -y - street.centre[1] })), 152, 1.45), props = buildProps(world, way, []);

it("the rider sits on a whole bicycle whose wheels turn", () => {
  const seats: (Seat | null | undefined)[] = [], figure = { group: new THREE.Group(), cloth: new THREE.MeshPhysicalMaterial(), update: (...all: unknown[]) => { seats.push(all[5] as Seat); } }, bike = new Bike(newCast()), crowd = { guests: [], update() {} };
  const stage = { world, way, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), figure, bike, cars: new Cars(world, street.cars, [], streetLoops(world, way)[0]), crowd, patches: new Patches(60), friend: new THREE.Group(), blocks: props.blocks, parked: props.cars, calm: false, people: () => 0, tall: () => 800 } as unknown as Stage;
  const chase = new Chase(stage, { seed: 20270104, sound: null, onStep() {} }); for (let i = 0; i < 90; i++) chase.step(1 / 60);
  const place = (bike as unknown as { parts: THREE.Matrix4[] }).parts.map(m => new THREE.Vector3().setFromMatrixPosition(m)), turned = (bike as unknown as { parts: THREE.Matrix4[] }).parts[2].elements[6];
  expect(seats.length).toBeGreaterThan(89); expect(seats.every(s => s && s.hips.y > .8 && s.hands.length === 2)).toBe(true);
  expect(place[3].z - place[2].z).toBeGreaterThan(1); expect(place[2].y).toBeCloseTo(.345, 2); expect(place[3].y).toBeCloseTo(.345, 1); expect(Math.abs(turned)).toBeGreaterThan(0);
  chase.dispose(); bike.dispose();
}, 30_000);
