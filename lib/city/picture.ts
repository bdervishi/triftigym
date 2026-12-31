import * as THREE from "three";
import { RIPPLE, SKY } from "./materials";
import type { Quality } from "./quality";
const COMMON = /* glsl */`
uniform sampler2D a, d; varying vec2 v;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;
/**
 * From the drawn scene to the finished picture: wet streets mirror what is on the screen, haze catches the light,
 * rays come from the sun, and the colours are set like in a film. Only one full-size pass, the rest is small.
 */
export class Picture {
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private readonly stage = new THREE.Scene(); private readonly eye = new THREE.Camera();
  private scene!: THREE.WebGLRenderTarget; private small: THREE.WebGLRenderTarget[] = []; private readonly shared: Record<string, THREE.IUniform>;
  private bright!: THREE.ShaderMaterial; private rays!: THREE.ShaderMaterial; private blur!: THREE.ShaderMaterial; private last!: THREE.ShaderMaterial; private readonly sun = new THREE.Vector3();
  constructor(private readonly renderer: THREE.WebGLRenderer, noise: THREE.Texture, private readonly toSun: THREE.Vector3) {
    this.quad.frustumCulled = false; this.stage.add(this.quad);
    this.shared = { a: { value: null }, d: { value: null }, nz: { value: noise }, ip: { value: new THREE.Matrix4() }, pr: { value: new THREE.Matrix4() }, iv: { value: new THREE.Matrix4() }, vi: { value: new THREE.Matrix4() }, cp: { value: new THREE.Vector3() }, sp: { value: new THREE.Vector2() }, on: { value: 0 }, r: { value: null }, b: { value: null }, by: { value: new THREE.Vector2() } };
  }
  private material(fragmentShader: string) { return new THREE.ShaderMaterial({ uniforms: this.shared, depthTest: false, depthWrite: false, fragmentShader, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }" }); }
  setup(width: number, height: number, q: Quality) {
    this.free();
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedInt248Type); depthTexture.format = THREE.DepthStencilFormat;
    this.scene = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: q.samples, depthTexture, stencilBuffer: true });
    this.small = [4, 4, 8, 8].map(part => new THREE.WebGLRenderTarget(Math.max(2, Math.round(width / part)), Math.max(2, Math.round(height / part)), { type: THREE.HalfFloatType, depthBuffer: false }));
    this.bright = this.material(`${COMMON} void main() { vec3 c = min(texture2D(a, v).rgb, vec3(8.)); float open = step(.99999, texture2D(d, v).r); gl_FragColor = vec4(c, open); }`);
    this.rays = this.material(`${COMMON} uniform sampler2D b; uniform vec2 sp; uniform float on; void main() { if (on <= 0.) { gl_FragColor = vec4(0.); return; } vec2 s = (sp - v) / ${q.rays}. * .92, u = v + s * hash(v * vec2(917., 613.)); vec3 c = vec3(0.); float g = 1.; for (int i = 0; i < ${q.rays}; i++) { vec4 t = texture2D(b, u); c += min(t.rgb, vec3(4.)) * t.a * g; g *= ${(0.1 ** (1 / q.rays)).toFixed(4)}; u += s; } gl_FragColor = vec4(c / ${q.rays}. * on, 1.); }`);
    this.blur = this.material(`${COMMON} uniform sampler2D b; uniform vec2 by; void main() { vec3 c = vec3(0.); float s = 0.; for (int i = -5; i <= 5; i++) { float w = exp(-float(i * i) / 11.); vec3 t = texture2D(b, v + by * float(i)).rgb; c += (by.x > 0. ? max(min(t, vec3(6.)) - 1.1, 0.) : t) * w; s += w; } gl_FragColor = vec4(c / s, 1.); }`);
    this.last = this.material(/* glsl */`${COMMON} ${SKY} uniform sampler2D nz, r, b; uniform mat4 ip, pr, iv, vi; uniform vec3 cp; ${RIPPLE}
vec3 place(vec2 u, float z) { vec4 p = ip * vec4(vec3(u, z) * 2. - 1., 1.); return p.xyz / p.w; }
vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec4 t = texture2D(a, v); vec3 c = min(t.rgb, vec3(8.)); float z = texture2D(d, v).r;
  if (z < 1.) {
    vec3 p = place(v, z), w = (iv * vec4(p, 1.)).xyz, V = normalize(w - cp); float D = length(p), wet = clamp((1. - t.a) / .9, 0., 1.);
    if (wet > .04) {
      vec3 n = ripple(w.xz, ${q.ripples ? "1." : "0."}), R = reflect(V, n); R.y = max(R.y, .012); vec3 seen = sky(normalize(vec3(R.x, max(R.y, .03), R.z))) * .5;
      ${q.mirror ? /* glsl */`vec3 rv = (vi * vec4(R, 0.)).xyz, q = p; float st = .3 + D * .012; q += rv * st * hash(gl_FragCoord.xy);
      for (int i = 0; i < ${q.mirror}; i++) {
        q += rv * st; vec4 s = pr * vec4(q, 1.); vec2 u = s.xy / s.w * .5 + .5; if (u.x < 0. || u.x > 1. || u.y > 1. || u.y < 0. || s.w < 0.) break;
        float zz = place(u, texture2D(d, u).r).z;
        if (q.z < zz - .02 && q.z > zz - 1.2 - st * 2.) {
          vec3 lo = q - rv * st, hi = q; for (int j = 0; j < 4; j++) { vec3 m = (lo + hi) * .5; vec4 e = pr * vec4(m, 1.); vec2 k = e.xy / e.w * .5 + .5; if (m.z < place(k, texture2D(d, k).r).z) hi = m; else lo = m; }
          vec4 e = pr * vec4(hi, 1.); u = e.xy / e.w * .5 + .5; float soft = .0016 + .0011 * length(hi - p); vec3 hit = vec3(0.); for (int j = -2; j <= 2; j++) hit += min(texture2D(a, u + vec2(0., float(j) * soft)).rgb, vec3(6.));
          vec2 rim = smoothstep(vec2(0.), vec2(.06), min(u, 1. - u)); seen = mix(seen, hit * .2, rim.x * rim.y); break;
        }
        st *= ${(1 + 2.6 / q.mirror).toFixed(3)};
      }` : ""}
      float F = mix(.045, 1., pow(1. - max(dot(-V, n), 0.), 4.4)); c = mix(c, seen, clamp(F * wet, 0., .9));
    }
    float s = max(dot(V, SUN), 0.), f = 1. - exp(-D * .0030 * exp(-max(w.y - cp.y, 0.) * .02)); c = mix(c, mix(vec3(.50, .42, .38), vec3(1.45, .82, .40), pow(s, 5.)), clamp(f, 0., .92));
  }
  c += texture2D(r, v).rgb * vec3(1., .70, .42) * .30 + texture2D(b, v).rgb * .13; c = film(c * .66);
  float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.16); c = mix(c * vec3(.90, .98, 1.12), c * vec3(1.05, 1., .94), smoothstep(0., .55, l)); c = pow(max(c, 0.), vec3(1. / 2.2));
  vec2 q = v - .5; c *= 1. - dot(q, q) * .5; c += (hash(v * vec2(1931., 1117.)) - .5) * .014; gl_FragColor = vec4(c, 1.);
}`);
  }
  private pass(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) { this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.stage, this.eye); }
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const u = this.shared, [half, ray, one, two] = this.small, sun = this.sun.copy(this.toSun).multiplyScalar(500).add(camera.position).project(camera);
    this.renderer.setRenderTarget(this.scene); this.renderer.render(scene, camera);
    u.a.value = this.scene.texture; u.d.value = this.scene.depthTexture; u.ip.value.copy(camera.projectionMatrixInverse); u.pr.value.copy(camera.projectionMatrix); u.iv.value.copy(camera.matrixWorld); u.vi.value.copy(camera.matrixWorldInverse); u.cp.value.copy(camera.position);
    const facing = camera.getWorldDirection(new THREE.Vector3()).dot(this.toSun); u.sp.value.set(sun.x * .5 + .5, sun.y * .5 + .5); u.on.value = Math.min(1, Math.max(0, (facing - .25) * 2.2));
    this.pass(this.bright, half); u.b.value = half.texture; this.pass(this.rays, ray); u.by.value.set(1.4 / one.width, 0); this.pass(this.blur, one); u.b.value = one.texture; u.by.value.set(0, 1.4 / two.height); this.pass(this.blur, two);
    u.r.value = ray.texture; u.b.value = two.texture; this.pass(this.last, null);
  }
  private free() { this.scene?.depthTexture?.dispose(); this.scene?.dispose(); this.small.forEach(t => t.dispose()); [this.bright, this.rays, this.blur, this.last].forEach(m => m?.dispose()); }
  dispose() { this.free(); this.quad.geometry.dispose(); }
}
