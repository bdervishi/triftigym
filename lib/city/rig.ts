import * as THREE from "three";
import type { Street } from "./pack";
const RAD = Math.PI / 180;
/** Angles of one step in degrees, from heel strike to heel strike. Taken from how people walk and run; forward is positive. */
const WALK = { hip: [28, 24, 14, 3, -7, -10, 4, 21, 31, 30], knee: [4, 16, 13, 6, 6, 22, 50, 60, 32, 7], ankle: [0, -5, 4, 8, 11, 2, -17, -3, 2, 1] };
const RUN = { hip: [34, 26, 8, -10, -18, -8, 18, 42, 48, 42], knee: [18, 40, 34, 18, 28, 74, 104, 92, 52, 22], ankle: [4, 14, 12, -8, -24, -14, 0, 4, 6, 6] };
function curve(values: number[], phase: number) {
  const n = values.length, u = (phase - Math.floor(phase)) * n, i = Math.floor(u), t = u - i, [a, b, c, d] = [-1, 0, 1, 2].map(k => values[(i + k + n) % n]);
  return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
}
export type Leg = { hip: number; knee: number; ankle: number };
/** Position of both legs. `go` fades from standing (0) to walking (1), `run` from walking to running. */
export function stride(phase: number, go: number, run: number): [Leg, Leg] {
  const leg = (at: number): Leg => { const mix = (key: keyof Leg, rest: number) => rest + (curve(WALK[key], at) * (1 - run) + curve(RUN[key], at) * run - rest) * go; return { hip: mix("hip", 1), knee: mix("knee", 3), ankle: mix("ankle", 2) }; };
  return [leg(phase), leg(phase + .5)];
}
/** Length of a full double step in metres, so the feet do not slide. */
export const strideLength = (speed: number) => Math.min(1.75, .62 + speed * .52) + Math.max(0, speed - 2.4) * .52;

/** Two bones from a root to a target, bent towards `pole`: the directions of both. The target may be out of reach. */
export function reach(root: THREE.Vector3, target: THREE.Vector3, upper: number, lower: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const way = target.clone().sub(root), d = Math.min(upper + lower - 1e-3, Math.max(Math.abs(upper - lower) + 1e-3, way.length())); way.normalize();
  const a = (upper * upper - lower * lower + d * d) / (2 * d), side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize(), joint = way.clone().multiplyScalar(a).addScaledVector(side, Math.sqrt(Math.max(0, upper * upper - a * a)));
  return [joint.clone().normalize(), way.multiplyScalar(d).sub(joint).normalize()];
}
/** Where a rider touches the bicycle, seen from the ground under it. */
export type Seat = { hips: THREE.Vector3; feet: [THREE.Vector3, THREE.Vector3]; hands: [THREE.Vector3, THREE.Vector3]; toes: [number, number]; lean: number; look: number };

/** The skeleton that all people in the street share, and the ways it can move. */
export class Rig {
  readonly bones: THREE.Bone[]; readonly rest: THREE.Vector3[];
  constructor(data: Pick<Street["walker"], "joint" | "parent">) {
    const at = (i: number) => new THREE.Vector3().fromArray(data.joint, i * 3);
    this.bones = Array.from(data.parent, () => new THREE.Bone()); this.rest = this.bones.map((_, i) => data.parent[i] < 0 ? at(i) : at(i).sub(at(data.parent[i])));
    this.bones.forEach((bone, i) => { bone.position.copy(this.rest[i]); if (data.parent[i] >= 0) this.bones[data.parent[i]].add(bone); });
  }
  /** Standing, walking, running. */
  walk(phase: number, go: number, run: number, lean = 0, breath = 0) {
    const [hips, chest, head, armL, foreL, handL, armR, foreR, handR, legL, shinL, footL, legR, shinR, footR] = this.bones, p = phase * Math.PI * 2, legs = stride(phase, go, run);
    let low = Infinity;
    for (const [side, thigh, shin, foot] of [[0, legL, shinL, footL], [1, legR, shinR, footR]] as const) {
      const l = legs[side], pitch = -l.hip + l.knee - l.ankle; thigh.rotation.set(-l.hip * RAD, 0, 0); shin.rotation.set(l.knee * RAD, 0, 0); foot.rotation.set(-l.ankle * RAD, 0, 0);
      const knee = Math.cos(l.hip * RAD) * .43, sole = knee + Math.cos((l.knee - l.hip) * RAD) * .415, tip = Math.sin(pitch * RAD); low = Math.min(low, .96 - .03 - sole - .085 * Math.cos(pitch * RAD) - Math.max(tip * .15, -tip * .06));
    }
    const flight = run * go * .035 * Math.max(0, Math.sin(p * 2 + 1.1)); hips.position.set(Math.sin(p) * .016 * go * (1 - run), this.rest[0].y - low + flight, 0);
    hips.rotation.set(run * go * .06, Math.sin(p + .3) * .09 * go, Math.cos(p) * .03 * go + lean * -.05 * go);
    chest.rotation.set(.03 + go * (.03 + run * .12), -Math.sin(p + .3) * .19 * go, -Math.cos(p) * .03 * go); chest.scale.setScalar(1 + breath * .004);
    head.rotation.set(-.02 - go * (.03 + run * .14), Math.sin(p + .3) * .09 * go + lean * .16, 0);
    const swing = Math.cos(p) * (20 + run * 22) * go, bend = 14 + 14 * go + run * go * 62;
    armL.rotation.set((swing - 4 * go + run * go * 6) * RAD, 0, .05 + run * go * .10); armR.rotation.set((-swing - 4 * go + run * go * 6) * RAD, 0, -.13 - run * go * .06);
    foreL.rotation.set(-(bend - Math.cos(p) * 8 * go) * RAD, 0, 0); foreR.rotation.set(-(bend + Math.cos(p) * 8 * go) * RAD, 0, 0); handL.rotation.set(-.08, 0, 0); handR.rotation.set(-.08, 0, 0);
  }
  /** Bends the body onto a bicycle: feet on the pedals, hands on the bar. `share` fades from the pose it is in. */
  sit(seat: Seat, share: number) {
    const { bones, rest } = this, goal = new Map<number, THREE.Quaternion>(), turn = (x: number, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    const hips = turn(seat.lean * .45), chest = turn(seat.lean); goal.set(0, hips.clone()); goal.set(1, hips.clone().invert().multiply(chest)); goal.set(2, chest.clone().invert().multiply(turn(seat.lean * .12, seat.look)));
    const from = (bone: number, at: THREE.Vector3, q: THREE.Quaternion) => rest[bone].clone().applyQuaternion(q).add(at), neck = from(1, seat.hips, hips);
    const limb = (first: number, at: THREE.Vector3, q: THREE.Quaternion, target: THREE.Vector3, pole: THREE.Vector3, end: THREE.Quaternion) => {
      const root = from(first, at, q), a = rest[first + 1], b = rest[first + 2], [u, v] = reach(root, target, a.length(), b.length(), pole);
      const up = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), u), low = new THREE.Quaternion().setFromUnitVectors(b.clone().normalize(), v); goal.set(first, q.clone().invert().multiply(up)); goal.set(first + 1, up.clone().invert().multiply(low)); goal.set(first + 2, low.clone().invert().multiply(end));
    };
    [9, 12].forEach((leg, i) => limb(leg, seat.hips, hips, seat.feet[i], new THREE.Vector3(i ? -.12 : .12, 0, 1), turn(seat.toes[i])));
    [3, 6].forEach((arm, i) => limb(arm, neck, chest, seat.hands[i], new THREE.Vector3(i ? -.75 : .75, -.8, -.35), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(i ? .35 : -.35, -.35, .87).normalize())));
    goal.forEach((q, i) => bones[i].quaternion.slerp(q, share)); bones[0].position.lerp(seat.hips, share);
  }
}
