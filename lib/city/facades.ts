import * as THREE from "three";
/**
 * The modules of the facades. The data of the houses know no windows, so a set of windows, shop fronts and rooms is
 * drawn once at the start and then put together differently for every house. Everything here is invented.
 */
export const WINDOWS = 8, FRONTS = 8, ROOMS = 6;
type Ink = CanvasRenderingContext2D;
/** Three drawings lie on top of each other: colour (see-through where the wall shows), matter (red glass, green light) and relief. */
type Sheet = { colour: Ink; matter: Ink; relief: Ink; w: number; h: number };
const grey = (v: number) => `rgb(${v},${v},${v})`;
function box(s: Sheet, x: number, y: number, w: number, h: number, colour: string | null, relief: number | null, matter = "#000") {
  if (colour) { s.colour.fillStyle = colour; s.colour.fillRect(x, y, w, h); }
  if (relief !== null) { s.relief.fillStyle = grey(relief); s.relief.fillRect(x, y, w, h); }
  s.matter.fillStyle = matter; s.matter.fillRect(x, y, w, h);
}
function shade(s: Sheet, x: number, y: number, w: number, h: number, from: number, to: number, side = false) {
  const g = s.colour.createLinearGradient(x, y, side ? x + w : x, side ? y : y + h); g.addColorStop(0, `rgba(12,9,6,${from})`); g.addColorStop(1, `rgba(12,9,6,${to})`); s.colour.fillStyle = g; s.colour.fillRect(x, y, w, h);
}
const chance = (seed: number) => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const SHUTTERS = ["#3d5a45", "#6b3a2c", "#5e6361", "#47525c"];

/** A window 2.75 m wide and 3.15 m high, drawn at 100 units per metre. */
function windowModule(s: Sheet, n: number) {
  const { w, h } = s, r = chance(n * 77 + 5), shutters = n < 5, wide = n === 5 || n === 6, ww = wide ? 158 : 104, wh = wide ? 150 : 176, x = (w - ww) / 2, y = 62;
  // rain has left marks below the sill
  for (let i = 0; i < 16; i++) shade(s, x - 14 + r() * (ww + 24), y + wh + 14, 2 + r() * 6, 30 + r() * 70, .1 * r(), 0);
  box(s, x - 14, y - 16, ww + 28, wh + 24, "#d8cfbd", 150); shade(s, x - 14, y - 16, ww + 28, wh + 24, .05, .22);
  if (n % 3 === 0) { box(s, x - 22, y - 30, ww + 44, 15, "#e2d9c8", 205); shade(s, x - 22, y - 15, ww + 44, 9, .5, 0); }
  box(s, x, y, ww, wh, "#17191b", 40);
  // the reveal: the upper and one side edge lie in shadow
  box(s, x + 4, y + 5, ww - 8, wh - 8, "#e9e6de", 74); shade(s, x + 4, y + 5, ww - 8, 12, .6, 0);
  const panes = wide ? [[0, .62], [.62, .38]] : [[0, .5], [.5, .5]], bar = !wide && n !== 7 ? .36 : 0;
  for (const [from, part] of panes) {
    const px = x + 9 + from * (ww - 18) + 3, pw = part * (ww - 18) - 6;
    for (const [py, ph] of bar ? [[y + 11, (wh - 20) * bar - 3], [y + 11 + (wh - 20) * bar + 3, (wh - 20) * (1 - bar) - 3]] : [[y + 11, wh - 20]]) {
      box(s, px, py, pw, ph, "#0d1114", 52, "#ff5a00");
      // curtains to the side, sometimes a blind
      if (n % 4 !== 3) { const cw = pw * (.24 + .3 * r()), left = from === 0; for (let k = 0; k < 7; k++) { const cx = left ? px + k * cw / 7 : px + pw - (k + 1) * cw / 7; box(s, cx, py, cw / 7 + .6, ph, k % 2 ? "#8b857a" : "#6e695f", null, k % 2 ? "#8cc800" : "#8ca000"); } }
      else box(s, px, py, pw, ph * .4, "#a49c8c", null, "#8cb400");
    }
  }
  box(s, x - 20, y + wh + 1, ww + 40, 9, "#e6dece", 235); shade(s, x - 18, y + wh + 10, ww + 36, 12, .55, 0);
  if (shutters) for (const side of [-1, 1]) {
    const sw = 50, sx = side < 0 ? x - 18 - sw : x + ww + 18, colour = SHUTTERS[n % SHUTTERS.length]; shade(s, sx + 4, y + 2, sw + 4, wh + 5, .5, .5); box(s, sx, y - 3, sw, wh + 4, colour, 190);
    for (let k = 0; k < 24; k++) { const sy = y + 5 + k * (wh - 12) / 24; if (k === 12) continue; box(s, sx + 6, sy, sw - 12, 4.4, "rgba(255,255,255,.12)", 205); box(s, sx + 6, sy + 4.4, sw - 12, 2.6, "rgba(0,0,0,.45)", 150); }
  }
  if (n === 6 || n === 2) { // French balcony
    const by = y + wh - 62; for (let k = 0; k <= 16; k++) box(s, x - 10 + k * (ww + 20) / 16 - 1, by, 2.4, 66, "#1c1f20", 235); box(s, x - 13, by - 4, ww + 26, 5, "#1c1f20", 250); box(s, x - 13, by + 60, ww + 26, 4, "#1c1f20", 250);
  }
}

/** A shop front 4.4 m wide and 4.1 m high. The glass opens into one of the rooms. */
const SIGNS = ["#16392b", "#5a1a16", "#1d2733", "#5e4518", "#2a2a2a", "#6a6257", "#3a2433", "#24464a"];
function frontModule(s: Sheet, n: number) {
  const { w, h } = s, top = 88, foot = h - 34, colour = SIGNS[n], frame = n % 2 ? "#2a2724" : "#4a453d";
  if (n === 5) { // entrance of the house between two small windows
    box(s, w / 2 - 80, 70, 160, h - 70, "#cfc5b2", 170); box(s, w / 2 - 62, 92, 124, h - 92, "#33261c", 70); shade(s, w / 2 - 62, 92, 124, 20, .7, 0);
    box(s, w / 2 - 54, 98, 108, 46, "#0d1114", 60, "#ff8c00"); for (const dx of [-50, 4]) { box(s, w / 2 + dx, 156, 46, 100, "#0f1215", 60, "#ff6400"); box(s, w / 2 + dx, 268, 46, 100, "#3d2d21", 95); }
    box(s, w / 2 - 6, 290, 5, 26, "#b08d4a", 200); box(s, w / 2 - 88, 58, 176, 14, "#dcd2c0", 215); shade(s, w / 2 - 84, 72, 168, 10, .5, 0);
    for (const x of [24, w - 84]) { box(s, x - 6, 134, 72, 122, "#cfc5b2", 165); box(s, x, 140, 60, 110, "#101418", 60, "#ff5a00"); box(s, x + 28, 140, 4, 110, "#ddd8cd", 80); }
    return;
  }
  // pillars at both sides, sign above, plinth below
  box(s, 0, 0, w, 14, "#cfc6b4", 205); shade(s, 0, 14, w, 12, .5, 0);
  box(s, 20, 30, w - 40, 50, colour, 190); shade(s, 20, 30, w - 40, 50, 0, .28); box(s, 20, 28, w - 40, 3, "#c9bfae", 225); shade(s, 20, 80, w - 40, 10, .7, .1);
  for (let k = 0, x = 70; k < 5 + n % 3; k++) { const lw = 14 + (n * 7 + k * 5) % 14; box(s, x, 47, lw, 16, "#e9dfc8", 215); x += lw + 9; } // stands for a name, says nothing
  box(s, 20, top, w - 40, foot - top + 8, frame, 100); shade(s, 20, top, w - 40, 24, .55, 0);
  const door = n % 3 === 1 ? 1 : n % 3 === 2 ? 0 : -1, cuts = door === 1 ? [28, w - 144, w - 132, w - 28] : door === 0 ? [28, 134, 146, w - 28] : [28, w / 2 - 5, w / 2 + 5, w - 28];
  for (let k = 0; k < 4; k += 2) {
    const x = cuts[k], pw = cuts[k + 1] - x, isDoor = pw < 120; box(s, x, top + 8, pw, (isDoor ? h - 8 : foot) - top - 8, "#0b0e10", 62, "#ff0000");
    if (isDoor) { box(s, x, top + 58, pw, 5, frame, 110); box(s, x, h - 34, pw, 34, frame, 100); box(s, x + (door === 1 ? 10 : pw - 15), 236, 5, 60, "#bdb6a8", 220); } else box(s, x - 8, foot, pw + 16, 34, "#78705f", 150);
  }
  if (n === 3 || n === 6) { // awning
    for (let k = 0; k < 14; k++) { box(s, 14 + k * (w - 28) / 14, 74, (w - 28) / 14 + .5, 52, k % 2 ? "#d9d0bd" : colour, 238); } shade(s, 14, 74, w - 28, 52, 0, .3); shade(s, 14, 126, w - 28, 26, .55, 0);
  }
}

/** What stands behind the glass, seen from the front: 4.4 m wide, 3.3 m high, lit from the ceiling. */
function room(c: Ink, w: number, h: number, n: number) {
  const r = chance(n * 311 + 9), g = c.createLinearGradient(0, 0, 0, h), warm = [["#ffd9a0", "#7a4d28"], ["#ffe9c9", "#8a7354"], ["#ffc98a", "#4e2f1c"], ["#fff0d8", "#96856c"], ["#e8f0ea", "#66756b"], ["#3a2c20", "#140f0b"]][n];
  g.addColorStop(0, warm[0]); g.addColorStop(1, warm[1]); c.fillStyle = g; c.fillRect(0, 0, w, h);
  const put = (x: number, y: number, a: number, b: number, colour: string) => { c.fillStyle = colour; c.fillRect(x, y, a, b); };
  if (n === 5) return;
  if (n === 0 || n === 4) for (let row = 0; row < 5; row++) { const y = 70 + row * 56; put(0, y + 44, w, 5, "#4a3220"); put(0, y + 49, w, 8, "rgba(0,0,0,.28)"); for (let x = 4; x < w - 12;) { const b = 9 + r() * 18, a = 16 + r() * 26, tone = ["#c65a2e", "#d9a441", "#e8dcc0", "#3f6b57", "#7d3b2c", "#c9b48a", "#35506a"][Math.floor(r() * 7)]; if (r() > .12) { put(x, y + 44 - a, b, a, tone); put(x + b * .7, y + 44 - a, b * .3, a, "rgba(0,0,0,.2)"); put(x + 2, y + 44 - a * .62, b - 4, a * .24, "rgba(255,250,235,.45)"); } x += b + 1 + r() * 5; } }
  if (n === 1) { put(0, 92, w, 5, "#5b5046"); for (let x = 8; x < w - 20; x += 13 + r() * 6) { const a = 90 + r() * 60; put(x, 97, 12 + r() * 5, a, ["#4c5a6b", "#b9ab93", "#7f3f35", "#2f3a35", "#d8cdb8", "#93765a"][Math.floor(r() * 6)]); } put(40, 262, 150, 68, "#8a6a4a"); put(40, 256, 150, 8, "#c4a47e"); for (let k = 0; k < 5; k++) put(50 + k * 27, 240 - k % 2 * 5, 22, 16 + k % 2 * 5, ["#d8cdb8", "#93765a", "#4c5a6b"][k % 3]); }
  if (n === 2) { put(0, 236, w, 96, "#3a2418"); put(0, 228, w, 9, "#a0764c"); for (let k = 0; k < 4; k++) { const x = 60 + k * 100; put(x - 1, 0, 2, 74, "#2a1c12"); const l = c.createRadialGradient(x, 84, 2, x, 84, 60); l.addColorStop(0, "rgba(255,240,200,1)"); l.addColorStop(.2, "rgba(255,214,140,.8)"); l.addColorStop(1, "rgba(255,190,110,0)"); c.fillStyle = l; c.fillRect(x - 60, 24, 120, 120); } for (let k = 0; k < 9; k++) put(30 + k * 44 + r() * 9, 196 + r() * 6, 9, 32, ["#6d8a5b", "#b77f3c", "#d9d2c2"][k % 3]); }
  if (n === 3) { for (const [x, a, b] of [[34, 110, 140], [168, 96, 96], [288, 120, 150]]) { put(x - 6, 62, a + 12, b + 12, "#4b4238"); put(x, 68, a, b, ["#c9845a", "#5f8372", "#d3b777"][x % 3]); put(x + 12, 68 + b * .45, a - 24, b * .3, "rgba(255,248,230,.5)"); } put(0, 288, w, 44, "#7d6a52"); }
  for (let k = 0; k < 2; k++) { // people in the back, only as soft shadows
    const x = 70 + r() * (w - 140), e = c.createRadialGradient(x, 178, 2, x, 178, 20); e.addColorStop(0, "rgba(30,20,14,.9)"); e.addColorStop(.8, "rgba(30,20,14,.85)"); e.addColorStop(1, "rgba(30,20,14,0)"); if (n % 2) { c.fillStyle = e; c.fillRect(x - 20, 158, 40, 40); put(x - 20, 194, 40, 140, "rgba(30,20,14,.85)"); }
  }
}

const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2), curve = Uint8Array.from({ length: 1025 }, (_, i) => Math.round((i / 1024) ** (1 / 2.2) * 255));
/** Draws all modules. `edge` is the size of one drawing in pixels. */
export function drawFacades(edge: number, anisotropy: number) {
  const layers = WINDOWS + FRONTS, colour = new Uint8Array(edge * edge * 4 * layers), matter = new Uint8Array(edge * edge * 4 * layers), rooms = new Uint8Array(edge * edge * 4 * ROOMS);
  const ink = () => { const c = document.createElement("canvas"); c.width = c.height = edge; const x = c.getContext("2d", { willReadFrequently: true }); if (!x) throw new Error("no 2d canvas"); return x; };
  const a = ink(), b = ink(), c = ink(), size = edge * edge;
  for (let n = 0; n < layers; n++) {
    const front = n >= WINDOWS, w = front ? 440 : 275, h = front ? 410 : 315;
    for (const [k, i] of [a, b, c].entries()) { i.setTransform(1, 0, 0, 1, 0, 0); i.clearRect(0, 0, edge, edge); if (k) { i.fillStyle = k === 1 ? "#000" : grey(128); i.fillRect(0, 0, edge, edge); } i.setTransform(edge / w, 0, 0, edge / h, 0, 0); }
    const sheet = { colour: a, matter: b, relief: c, w, h }; if (front) frontModule(sheet, n - WINDOWS); else windowModule(sheet, n);
    const p = a.getImageData(0, 0, edge, edge).data, m = b.getImageData(0, 0, edge, edge).data, r = c.getImageData(0, 0, edge, edge).data, at = n * size * 4;
    for (let i = 0; i < size; i++) {
      const o = i * 4, t = at + ((edge - 1 - Math.floor(i / edge)) * edge + i % edge) * 4, cover = p[o + 3] / 255; // stored bottom up, colour already weighted with its cover
      for (let k = 0; k < 3; k++) colour[t + k] = curve[Math.round(linear[p[o + k]] * cover * 1024)]; colour[t + 3] = p[o + 3];
      const right = r[i % edge < edge - 1 ? o + 4 : o], left = r[i % edge ? o - 4 : o], up = r[i >= edge ? o - edge * 4 : o], down = r[i < size - edge ? o + edge * 4 : o];
      matter[t] = m[o]; matter[t + 1] = m[o + 1]; matter[t + 2] = Math.max(0, Math.min(255, 128 + (left - right) * .8)); matter[t + 3] = Math.max(0, Math.min(255, 128 + (down - up) * .8));
    }
  }
  for (let n = 0; n < ROOMS; n++) { a.setTransform(edge / 440, 0, 0, edge / 330, 0, 0); room(a, 440, 330, n); const p = a.getImageData(0, 0, edge, edge).data; for (let y = 0; y < edge; y++) rooms.set(p.subarray(y * edge * 4, (y + 1) * edge * 4), (n * size + (edge - 1 - y) * edge) * 4); }
  const texture = (data: Uint8Array<ArrayBuffer>, depth: number, space: string) => { const t = new THREE.DataArrayTexture(data, edge, edge, depth); t.format = THREE.RGBAFormat; t.colorSpace = space as THREE.ColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null as never; }; return t; };
  return { colour: texture(colour, layers, THREE.SRGBColorSpace), matter: texture(matter, layers, THREE.NoColorSpace), rooms: texture(rooms, ROOMS, THREE.SRGBColorSpace) };
}

/** Four seamless noises in one picture: large clouds, fine grain, blotches and thin cracks. Saves the shaders a lot of arithmetic. */
export function drawNoise(edge = 512) {
  const data = new Uint8Array(edge * edge * 4), r = chance(4711);
  const layer = (cells: number) => { const v = Float32Array.from({ length: cells * cells }, r); return (x: number, y: number) => { const u = x * cells / edge, w = y * cells / edge, i = Math.floor(u), j = Math.floor(w), s = (t: number) => t * t * (3 - 2 * t), a = s(u - i), b = s(w - j), at = (p: number, q: number) => v[(q % cells) * cells + p % cells]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const octaves = [4, 8, 16, 32, 64, 128].map(layer), grain = layer(256), blot = layer(24), wave = [5, 11, 23].map(layer);
  for (let y = 0, o = 0; y < edge; y++) for (let x = 0; x < edge; x++, o += 4) {
    let f = 0, k = .5; for (const l of octaves) { f += l(x, y) * k; k /= 2; } const c = wave[0](x, y) * .55 + wave[1](x, y) * .3 + wave[2](x, y) * .15;
    data[o] = f * 255; data[o + 1] = (grain(x, y) * .6 + octaves[5](x, y) * .4) * 255; data[o + 2] = blot(x, y) * 255; data[o + 3] = Math.max(0, 1 - Math.abs(c - .5) * 90) * 255;
  }
  const t = new THREE.DataTexture(data, edge, edge, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
