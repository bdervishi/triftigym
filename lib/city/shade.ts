import * as THREE from "three";
import { SUN } from "./world";
/** Laid over the ground without touching the alpha channel, where the ground keeps how wet it is. */
export const keepWet = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
type Shape = { head?: string; body?: string; uniforms?: Record<string, THREE.IUniform>; key: string };
/** One value for a single body, one per piece for many: how much sun it gets and how the ground rises behind it. */
export type Cast = { dark: THREE.IUniform<number>; slope: THREE.IUniform<number>; ground: THREE.IUniform<number> };
export const newCast = (): Cast => ({ dark: { value: 0 }, slope: { value: 0 }, ground: { value: 0 } });
/**
 * The long evening shadow of something that moves: the same shape, laid flat on the ground away from the sun.
 * Without `cast` it reads the instance attribute `lit` (sun, slope); the ground is then the origin of the instance.
 */
export function flatShadow(shape: Shape, cast?: Cast) {
  const dark = new THREE.MeshBasicMaterial({ color: 0x07080c, ...keepWet, side: THREE.DoubleSide, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  dark.customProgramCacheKey = () => `shadow ${shape.key} ${!!cast}`;
  dark.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shape.uniforms, cast);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${cast ? "uniform float dark, slope, ground;" : "attribute vec2 lit;"} varying float vFar, vDark;\n${shape.head ?? ""}`).replace("#include <begin_vertex>", `#include <begin_vertex>\n${shape.body ?? ""}`)
      .replace("#include <project_vertex>", `${cast ? "mat4 m = modelMatrix; vDark = dark;" : "mat4 m = modelMatrix * instanceMatrix; float slope = lit.y, ground = m[3].y; vDark = lit.x;"}
vec4 w = m * vec4(transformed, 1.); float up = max(w.y - ground, 0.), far = up / ${SUN[1].toFixed(4)}; w.xyz -= vec3(${SUN.map(n => n.toFixed(4)).join(",")}) * far; w.y = ground + .015 + slope * far; vFar = up / 1.8; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFar, vDark;").replace("#include <opaque_fragment>", "diffuseColor.a = vDark * mix(.74, .34, clamp(vFar, 0., 1.)); if (diffuseColor.a < .01) discard;\n#include <opaque_fragment>");
  };
  return dark;
}
/** Soft dark patches where something touches the ground. */
export class Patches {
  readonly mesh: THREE.InstancedMesh; private n = 0; private readonly dummy = new THREE.Object3D();
  constructor(most: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...keepWet, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, vertexShader: "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }", fragmentShader: "varying vec2 p; void main() { vec2 q = max(abs(p) - .45, 0.) / .55; float f = max(0., 1. - length(q)); gl_FragColor = vec4(.02, .02, .025, f * f * .72); }" }), most);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.count = 0;
  }
  clear() { this.n = 0; }
  add(x: number, y: number, z: number, turn: number, wide: number, long: number) { if (this.n >= this.mesh.instanceMatrix.count) return; const d = this.dummy; d.position.set(x, y + .02, z); d.rotation.y = turn; d.scale.set(wide, 1, long); d.updateMatrix(); this.mesh.setMatrixAt(this.n++, d.matrix); }
  done() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
