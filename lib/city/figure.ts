import * as THREE from "three";
import type { Street } from "./pack";
import { SUN } from "./world";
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

const keepWet = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
export class Figure {
  readonly group = new THREE.Group();
  private readonly bones: THREE.Bone[]; private readonly rest: THREE.Vector3[]; private phase = 0; private go = 0; private run = 0; private time = 0; private lean = 0;
  private readonly cast: { ground: THREE.IUniform<number>; slope: THREE.IUniform<number>; dark: THREE.IUniform<number> } = { ground: { value: 0 }, slope: { value: 0 }, dark: { value: 0 } };
  private readonly parts: { dispose(): void }[] = [];
  constructor(data: Street["walker"]) {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(data.position, v => v / 1e4), 3)); g.setAttribute("normal", new THREE.BufferAttribute(data.normal, 3, true));
    const tone = new THREE.Color(); g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: data.colour.length }, (_, i) => { if (i % 3 === 0) tone.setRGB(data.colour[i] / 255, data.colour[i + 1] / 255, data.colour[i + 2] / 255, THREE.SRGBColorSpace); return [tone.r, tone.g, tone.b][i % 3]; }), 3));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(data.bone, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(data.weight, 4, true)); g.setIndex(new THREE.BufferAttribute(data.index, 1));
    const at = (i: number) => new THREE.Vector3().fromArray(data.joint, i * 3);
    this.bones = Array.from(data.parent, () => new THREE.Bone()); this.rest = this.bones.map((_, i) => data.parent[i] < 0 ? at(i) : at(i).sub(at(data.parent[i])));
    this.bones.forEach((bone, i) => { bone.position.copy(this.rest[i]); if (data.parent[i] >= 0) this.bones[data.parent[i]].add(bone); });
    const cloth = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .84, sheen: .14, sheenRoughness: .5, sheenColor: new THREE.Color(1, .86, .7) }), body = new THREE.SkinnedMesh(g, cloth);
    body.add(this.bones[0]); body.updateMatrixWorld(true); const skeleton = new THREE.Skeleton(this.bones); body.bind(skeleton); body.receiveShadow = true; body.frustumCulled = false;
    // The long evening shadow: the same body, laid flat on the ground away from the sun.
    const dark = new THREE.MeshBasicMaterial({ color: 0x07080c, ...keepWet, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    dark.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.cast);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float ground, slope; varying float vFar;").replace("#include <project_vertex>", `vec4 w = modelMatrix * vec4(transformed, 1.); float up = max(w.y - ground, 0.); float far = up / ${(SUN[1]).toFixed(4)}; w.xyz -= vec3(${SUN.map(n => n.toFixed(4)).join(",")}) * far; w.y = ground + .015 + slope * far; vFar = up / 1.8; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float dark; varying float vFar;").replace("#include <opaque_fragment>", "diffuseColor.a = dark * mix(.74, .34, clamp(vFar, 0., 1.));\n#include <opaque_fragment>");
    };
    const shadow = new THREE.SkinnedMesh(g, dark); shadow.bind(skeleton, body.bindMatrix); shadow.frustumCulled = false; shadow.renderOrder = 2;
    const spotShape = new THREE.CircleGeometry(.46, 24).rotateX(-Math.PI / 2), spot = new THREE.Mesh(spotShape, new THREE.ShaderMaterial({ ...keepWet, vertexShader: "varying vec2 p; void main() { p = position.xz / .46; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 p; void main() { float f = max(0., 1. - length(p)); gl_FragColor = vec4(.02, .02, .025, f * f * .8); }" })); spot.position.y = .02; spot.renderOrder = 1;
    this.group.add(body, shadow, spot); this.parts.push(g, cloth, dark, spotShape, spot.material, skeleton);
  }
  /** Moves the body: how fast it goes, how sharply it turns, how much sun it gets. */
  update(dt: number, speed: number, turn: number, sun: number, far: number) {
    this.time += dt; const ease = (k: number) => 1 - Math.exp(-dt * k); this.go += ((speed > .15 ? Math.min(1, speed / 1.1) : 0) - this.go) * ease(9); this.run += (Math.min(1, Math.max(0, (speed - 2.3) / 1.5)) - this.run) * ease(6); this.lean += (Math.max(-1, Math.min(1, turn)) - this.lean) * ease(6);
    this.phase += dt * speed / strideLength(speed); if (this.go < .02) this.phase = 0;
    const [hips, chest, head, armL, foreL, handL, armR, foreR, handR, legL, shinL, footL, legR, shinR, footR] = this.bones, { go, run } = this, p = this.phase * Math.PI * 2, breath = Math.sin(this.time * 1.7), legs = stride(this.phase, go, run);
    let low = Infinity;
    for (const [side, thigh, shin, foot] of [[0, legL, shinL, footL], [1, legR, shinR, footR]] as const) {
      const l = legs[side], pitch = -l.hip + l.knee - l.ankle; thigh.rotation.x = -l.hip * RAD; shin.rotation.x = l.knee * RAD; foot.rotation.x = -l.ankle * RAD;
      const knee = Math.cos(l.hip * RAD) * .43, sole = knee + Math.cos((l.knee - l.hip) * RAD) * .415, tip = Math.sin(pitch * RAD); low = Math.min(low, .96 - .03 - sole - .085 * Math.cos(pitch * RAD) - Math.max(tip * .15, -tip * .06));
    }
    const flight = run * go * .035 * Math.max(0, Math.sin(p * 2 + 1.1)); hips.position.set(Math.sin(p) * .016 * go * (1 - run), this.rest[0].y - low + flight, 0);
    hips.rotation.set(run * go * .06, Math.sin(p + .3) * .09 * go, Math.cos(p) * .03 * go + this.lean * -.05 * go);
    chest.rotation.set(.03 + go * (.03 + run * .12), -Math.sin(p + .3) * .19 * go, -Math.cos(p) * .03 * go); chest.scale.setScalar(1 + breath * .004);
    head.rotation.set(-.02 - go * (.03 + run * .14), Math.sin(p + .3) * .09 * go + this.lean * .16, 0);
    const swing = Math.cos(p) * (20 + run * 22) * go, bend = 14 + 14 * go + run * go * 62;
    armL.rotation.set((swing - 4 * go + run * go * 6) * RAD, 0, .05 + run * go * .10); armR.rotation.set((-swing - 4 * go + run * go * 6) * RAD, 0, -.13 - run * go * .06);
    foreL.rotation.x = -(bend - Math.cos(p) * 8 * go) * RAD; foreR.rotation.x = -(bend + Math.cos(p) * 8 * go) * RAD; handL.rotation.x = handR.rotation.x = -.08;
    this.cast.ground.value = this.group.position.y; this.cast.slope.value = far; this.cast.dark.value = sun;
  }
  dispose() { this.parts.forEach(p => p.dispose()); }
}
