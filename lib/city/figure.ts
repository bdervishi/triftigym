import * as THREE from "three";
import type { Folk, Street } from "./pack";
import { Rig, strideLength, type Seat } from "./rig";
import { flatShadow, newCast } from "./shade";
/** The person you move through the street. */
export class Figure {
  readonly group = new THREE.Group();
  private readonly rig: Rig; private phase = 0; private go = 0; private run = 0; private time = 0; private lean = 0; private sits = 0; private seat: Seat | null = null;
  readonly cast = newCast(); readonly cloth: THREE.MeshPhysicalMaterial;
  private readonly parts: { dispose(): void }[] = [];
  constructor(data: Street["walker"], rough: Folk) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(data.position, v => v / 1e4), 3)); g.setAttribute("normal", new THREE.BufferAttribute(data.normal, 3, true));
    const tone = new THREE.Color(); g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: data.colour.length }, (_, i) => { if (i % 3 === 0) tone.setRGB(data.colour[i] / 255, data.colour[i + 1] / 255, data.colour[i + 2] / 255, THREE.SRGBColorSpace); return [tone.r, tone.g, tone.b][i % 3]; }), 3));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(data.bone, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(data.weight, 4, true)); g.setIndex(new THREE.BufferAttribute(data.index, 1));
    this.rig = new Rig(data); const { bones } = this.rig;
    const cloth = this.cloth = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .84, sheen: .14, sheenRoughness: .5, sheenColor: new THREE.Color(1, .86, .7) }), body = new THREE.SkinnedMesh(g, cloth);
    body.add(bones[0]); body.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(bones); body.bind(skeleton); body.receiveShadow = true; body.frustumCulled = false;
    const dark = flatShadow({ key: "figure" }, this.cast);
    const few = new THREE.BufferGeometry(); few.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(rough.position, v => v / 1e4), 3)); few.setAttribute("skinIndex", new THREE.BufferAttribute(rough.bone, 4)); few.setAttribute("skinWeight", new THREE.BufferAttribute(rough.weight, 4, true)); few.setIndex(new THREE.BufferAttribute(rough.index, 1));
    const shadow = new THREE.SkinnedMesh(few, dark); shadow.bind(skeleton, body.bindMatrix); shadow.frustumCulled = false; shadow.renderOrder = 2;
    this.group.rotation.order = "YXZ"; this.group.add(body, shadow); this.parts.push(g, few, cloth, dark, skeleton);
  }
  /** How it moves: speed, how sharply it turns, how much sun it gets, how the ground rises, and the seat when it rides. */
  update(dt: number, speed: number, turn: number, sun: number, far: number, seat: Seat | null = null) {
    this.time += dt; const ease = (k: number) => 1 - Math.exp(-dt * k), walks = seat ? 0 : speed; this.go += ((walks > .15 ? Math.min(1, walks / 1.1) : 0) - this.go) * ease(9); this.run += (Math.min(1, Math.max(0, (walks - 2.3) / 1.5)) - this.run) * ease(6); this.lean += (Math.max(-1, Math.min(1, turn)) - this.lean) * ease(6);
    this.phase += dt * walks / strideLength(walks); if (this.go < .02) this.phase = 0;
    this.rig.walk(this.phase, this.go, this.run, seat ? 0 : this.lean, Math.sin(this.time * 1.7)); if (seat) this.seat = seat; this.sits = dt ? Math.min(1, Math.max(0, this.sits + dt * (seat ? 2.6 : -3.2))) : seat ? 1 : 0; if (this.sits && this.seat) this.rig.sit(this.seat, this.sits * this.sits * (3 - 2 * this.sits));
    this.cast.ground.value = this.group.position.y; this.cast.slope.value = far; this.cast.dark.value = sun;
  }
  dispose() { this.parts.forEach(p => p.dispose()); }
}
