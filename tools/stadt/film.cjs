// Pictures from the street for the reel, the start page and the link preview, drawn by the same code as /stadt.
// usage: node film.cjs <shot|all> <folder> [--at=0,1.5] [--size=1080x1920] [--jobs=2]     then: sh schnitt.sh <folder> <out.mp4>
// Shots are independent of each other: every shot can run in its own process. Needs Playwright with Chromium.
const fs = require("fs"), http = require("http"), path = require("path"), { chromium } = require("playwright"), { rolldown } = require("rolldown");
const root = path.join(__dirname, "../.."), args = process.argv.slice(2), [name, out] = args.filter(a => !a.startsWith("--")), option = (key, other) => (args.find(a => a.startsWith(`--${key}=`)) ?? `=${other}`).split("=")[1];
const FPS = 30, SHOTS = JSON.parse(fs.readFileSync(path.join(__dirname, "film.json"), "utf8")).bilder;
if (!out || (name !== "all" && !SHOTS[name])) { console.error(`usage: node film.cjs <${Object.keys(SHOTS).join("|")}|all> <folder> [--at=seconds] [--size=1080x1920] [--jobs=2]`); process.exit(1); }

const entry = `import { loadStreet } from "@/lib/city/pack"; import { StreetWalk } from "@/lib/city/walk"; import { shots } from "./film-kamera";
const picture = url => fetch(url).then(r => r.blob()).then(b => createImageBitmap(b, { imageOrientation: "flipY" }));
window.ready = (async () => { const [street, room] = await Promise.all([loadStreet("/stadt/strasse-2.bin", () => {}), picture("/stadt/studio.webp")]);
  const w = new StreetWalk(document.querySelector("canvas"), street, { calm: false, touch: false, step: 3, room, wishes: null, onStatus() {}, onArrive() {}, onLost() {} }); await w.warm(); window.film = shots(w); })();`;
(async () => {
  const bundle = await rolldown({ input: "film-start", cwd: __dirname, resolve: { alias: { "@": root } }, logLevel: "silent", plugins: [{ name: "start", resolveId: id => id === "film-start" ? path.join(__dirname, "film-start.js") : null, load: id => id.endsWith("film-start.js") ? entry : null }] });
  const code = (await bundle.generate({ format: "esm", codeSplitting: false })).output[0].code; await bundle.close();
  const server = http.createServer((q, s) => {
    if (q.url === "/") { s.setHeader("content-type", "text/html"); return s.end("<!doctype html><style>*{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas><script type=module src=/film.js></script>"); }
    if (q.url === "/film.js") { s.setHeader("content-type", "text/javascript"); return s.end(code); }
    const file = path.join(root, "public", path.normalize(q.url)); if (!fs.existsSync(file)) { s.writeHead(404); return s.end(); } fs.createReadStream(file).pipe(s);
  }); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const [width, height] = option("size", "1080x1920").split("x").map(Number), only = option("at", ""), browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }), todo = name === "all" ? Object.keys(SHOTS) : [name];
  await Promise.all(Array.from({ length: +option("jobs", 1) }, async () => {
    for (let shot; (shot = todo.shift());) {
      const folder = path.join(out, shot); fs.mkdirSync(folder, { recursive: true });
      const page = await browser.newPage({ viewport: { width, height } }); page.on("pageerror", e => { console.error(e.message); process.exit(1); });
      await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction("window.ready"); await page.evaluate("window.ready"); await page.evaluate(n => film.begin(n), shot);
      const count = Math.round(SHOTS[shot].sekunden * FPS), wanted = new Set(only ? only.split(",").map(s => Math.round(s * FPS)) : Array.from({ length: count }, (_, i) => i)), started = Date.now();
      for (let i = 0; i < count; i++) {
        const picture = await page.evaluate(([i, u, dt, draw]) => film.frame(i, u, dt, draw), [i, i / (count - 1), 1 / FPS, wanted.has(i)]);
        if (picture) fs.writeFileSync(path.join(folder, `${String(i).padStart(4, "0")}.jpg`), Buffer.from(picture.split(",")[1], "base64"));
      }
      console.log(shot, wanted.size, "pictures,", Math.round((Date.now() - started) / 1000), "s"); await page.close();
    }
  }));
  await browser.close(); server.close();
})();
