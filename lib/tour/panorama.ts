/** Draws full panoramas with WebGL. One view, or two while flying from one area to the next. */
export type Camera = { yaw: number; pitch: number; /** tan(half the view height) */ scale: number; /** 0 = normal, 1 = "little planet" */ bend: number; /** motion blur along the flight, 0 to 1 */ blur: number };
type Picture = TexImageSource & { width: number; height: number };

const VERTEX = "attribute vec2 p; varying vec2 v; void main() { v = p; gl_Position = vec4(p, 0., 1.); }";
const FRAGMENT = `
precision highp float;
varying vec2 v; uniform float aspect, mixed; uniform sampler2D texA, texB; uniform vec3 viewA, viewB; uniform vec2 moreA, moreB;
const float PI = 3.141592653589793;
vec3 look(sampler2D tex, vec2 at, vec3 view, float bend) {
  vec2 q = at * vec2(aspect, 1.) * view.z; float r = length(q), k = r * r / ((bend + 1.) * (bend + 1.));
  float c = (-k * bend + sqrt(max(0., 1. + k * (1. - bend * bend)))) / (k + 1.);
  vec3 d = vec3(q * (bend + c) / (bend + 1.), c);
  float cp = cos(view.y), sp = sin(view.y); d = vec3(d.x, d.y * cp + d.z * sp, d.z * cp - d.y * sp);
  float yaw = atan(d.x, d.z) + view.x;
  return texture2D(tex, vec2(fract(yaw / (2. * PI) + .5), .5 - asin(clamp(normalize(d).y, -1., 1.)) / PI)).rgb;
}
vec3 shot(sampler2D tex, vec3 view, vec2 more) {
  if (more.y < .01) return look(tex, v, view, more.x);
  vec3 sum = vec3(0.); for (int i = 0; i < 8; i++) sum += look(tex, v * (1. - more.y * .32 * float(i) / 7.), view, more.x); return sum / 8.;
}
void main() {
  vec3 color = mixed < 1. ? shot(texA, viewA, moreA) : vec3(0.); if (mixed > 0.) color = mix(color, shot(texB, viewB, moreB), mixed);
  gl_FragColor = vec4(color, 1.);
}`;

export class Panorama {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private textures = new Map<string, WebGLTexture>();
  private limit: number;
  /** Throws when the device cannot show it; the caller then falls back to the flat picture. */
  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("webgl_unavailable");
    this.gl = gl; this.limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("webgl_program");
    this.program = program; gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.at("texA"), 0); gl.uniform1i(this.at("texB"), 1);
  }
  private at(name: string) { return this.gl.getUniformLocation(this.program, name); }
  has(key: string) { return this.textures.has(key); }
  put(key: string, picture: Picture) {
    const gl = this.gl; let source: TexImageSource = picture;
    if (picture.width > this.limit) {
      const small = document.createElement("canvas"); small.width = this.limit; small.height = this.limit / 2;
      small.getContext("2d")!.drawImage(picture as CanvasImageSource, 0, 0, small.width, small.height); source = small;
    }
    const texture = this.textures.get(key) ?? gl.createTexture()!; this.textures.set(key, texture);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  }
  /** Frees big pictures of other areas: each one takes about 25 MB on the graphics chip. */
  keep(keys: string[]) { for (const [key, texture] of this.textures) if (!keys.includes(key)) { this.gl.deleteTexture(texture); this.textures.delete(key); } }
  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2), width = Math.round(this.canvas.clientWidth * ratio), height = Math.round(this.canvas.clientHeight * ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    this.gl.viewport(0, 0, width, height); this.gl.uniform1f(this.at("aspect"), width / Math.max(1, height));
  }
  draw(a: { key: string; camera: Camera }, b?: { key: string; camera: Camera }, mixed = 0) {
    const gl = this.gl, rad = Math.PI / 180;
    ([["A", a, 0], ["B", b ?? a, 1]] as const).forEach(([name, { key, camera }, unit]) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.textures.get(key) ?? null);
      gl.uniform3f(this.at(`view${name}`), camera.yaw * rad, camera.pitch * rad, camera.scale); gl.uniform2f(this.at(`more${name}`), camera.bend, camera.blur);
    });
    gl.uniform1f(this.at("mixed"), b ? mixed : 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  dispose() { this.keep([]); this.gl.deleteProgram(this.program); }
}

export function loadPicture(url: string): Promise<HTMLImageElement> {
  const image = new Image(); image.crossOrigin = "anonymous"; image.src = url;
  return image.decode().then(() => image);
}
