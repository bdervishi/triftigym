// Everything that happens in the scenes, played by the game's own sound. usage: node jagd-klang.cjs <takt.json> <out.wav>
const fs = require("fs"), path = require("path"), { chromium } = require("playwright"), { rolldown } = require("rolldown"), root = path.join(__dirname, "../.."), [beat, out] = process.argv.slice(2);
if (!out) { console.error("usage: node jagd-klang.cjs <takt.json> <out.wav>"); process.exit(1); }
(async () => {
  const takt = JSON.parse(fs.readFileSync(beat, "utf8")), bundle = await rolldown({ input: "s", cwd: __dirname, resolve: { alias: { "@": root } }, logLevel: "silent", plugins: [{ name: "s", resolveId: id => id === "s" ? path.join(__dirname, "s.js") : null, load: id => id.endsWith("/s.js") ? `import { Sound } from "@/lib/city/chase/sound"; window.Sound = Sound;` : null }] }), code = (await bundle.generate({ format: "iife" })).output[0].code;
  const browser = await chromium.launch(), page = await browser.newPage(); page.on("pageerror", e => { console.error(e.message); process.exit(1); }); await page.setContent("<p>"); await page.addScriptTag({ content: code });
  const data = await page.evaluate(async ({ ereignisse, ende }) => {
    const ctx = new OfflineAudioContext(1, Math.ceil((ende + 1) * 44100), 44100), sound = new Sound(ctx), at = new Map(); for (const e of ereignisse) { const t = Math.max(.003, e.t); at.set(t, [...at.get(t) ?? [], e]); }
    for (const [t, list] of at) void ctx.suspend(t).then(() => { for (const e of list) sound.play({ ...e, hazard: { kind: e.by }, by: e.by }); void ctx.resume(); });
    const wave = (await ctx.startRendering()).getChannelData(0), small = new Int16Array(wave.length); for (let i = 0; i < wave.length; i++) small[i] = Math.max(-1, Math.min(1, wave[i])) * 32767; const b = new Uint8Array(small.buffer); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s);
  }, takt);
  await browser.close(); const pcm = Buffer.from(data, "base64"), head = Buffer.alloc(44); head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(44100, 24); head.writeUInt32LE(88200, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.length, 40); fs.writeFileSync(out, Buffer.concat([head, pcm])); console.log("KLANG", takt.ereignisse.length, "Ereignisse");
})();
