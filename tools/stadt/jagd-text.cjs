// Puts the scenes of the game, the game's own display, titles and controls into one picture per frame.
// usage: node jagd-text.cjs <folder with scenes> <out folder> [a|b|c] [seconds ...]     Also writes takt.json for the sound.
// Instagram covers the top 220 and the bottom 380 pixels and a strip on the right, so all words stay between them.
const fs = require("fs"), http = require("http"), path = require("path"), { chromium } = require("playwright");
const root = path.join(__dirname, "../.."), [from, out, version = "a", ...only] = process.argv.slice(2), BOOK = JSON.parse(fs.readFileSync(path.join(__dirname, "jagd.json"), "utf8")), FPS = 30;
if (!out || !BOOK.anfaenge[version]) { console.error("usage: node jagd-text.cjs <folder with scenes> <out folder> [a|b|c] [seconds ...]"); process.exit(1); }
const start = BOOK.anfaenge[version], read = f => fs.readFileSync(path.join(root, f)), font = (family, file) => `@font-face{font-family:${family};font-weight:200 800;src:url(data:font/woff2;base64,${read(`node_modules/@fontsource-variable/${file}`).toString("base64")})}`;
let clock = 0; const shots = BOOK.film.map((n, i) => { const name = n === "ANFANG" ? start.bild : n, plan = BOOK.bilder[name], count = Math.round(plan.sekunden * FPS), shot = { i, name, count, from: clock, full: !plan.gross, title: n === "ANFANG" ? start.titel : BOOK.titel[name], log: JSON.parse(fs.readFileSync(path.join(from, name, "stand.json"), "utf8")) }; clock += count; return shot; }), total = clock;
// The line under the logo would be too small to read on a phone, so only the logo itself is shown. Signs and words of the presents come from the game itself.
const source = read("components/city/city-chase.tsx").toString(), signs = Object.fromEntries([...source.match(/Record<Gift, string> = \{(.+?)\};/)[1].matchAll(/(\w+): "([^"]+)"/g)].map(m => [m[1], m[2]])), gifts = Object.fromEntries([...read("lib/city/chase/balance.ts").toString().matchAll(/(\w+): \{ name: "([^"]+)", text: "([^"]+)" \}/g)].map(m => [m[1], { name: m[2], text: m[3] }]));
const lines = text => text.split("|").map(l => `<span>${l.replace(/\*(.+)\*/, "<b>$1</b>")}</span>`).join(""), css = read("app/stadt/fadenjagd.css").toString(), logo = read("public/branding/gymora-logo.svg").toString().replaceAll("#19232b", "#f8f9f5").replace(/<path[^>]* d="M[\d.]+ 2[36][\d.]+L[^>]*>/g, "");
const html = `<!doctype html><meta charset="utf-8"><style>${font("B", "bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")}${font("I", "instrument-sans/files/instrument-sans-latin-wght-normal.woff2")}
${css} .ch,.ch *{animation:none!important}
:root{--lime:#35df89;--ui-display:B;--ui-body:I}*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;background:#f8f9f5;color:#141b17;font-family:I}body>*{position:absolute}
#full{inset:0;width:1080px;height:1920px}#shade{inset:0 0 auto;height:900px;background:linear-gradient(rgb(20 27 23/.62),rgb(20 27 23/.46) 50%,rgb(20 27 23/0))}
h1{left:72px;top:250px;font:750 118px/1 B;letter-spacing:-.045em}h1 span{display:block;white-space:nowrap}h1 b{font-weight:inherit}body[data-full="1"] h1{color:#fff}body[data-full="1"] h1 b{color:#35df89}
#window{left:60px;top:410px;width:960px;height:700px;border-radius:44px;overflow:hidden}#window img{width:960px;height:700px;display:block}#game{position:absolute;inset:0;width:600px;height:437.5px;zoom:1.6;color:#fff}#game .ch-thread{max-width:none}#game .ch-top{right:18px;grid-template-columns:1fr}
#control{left:60px;top:1140px;width:960px;height:380px;border-radius:44px;background:#141b17;color:#fff;overflow:hidden}#control>div{position:absolute;inset:0}
.track{position:absolute;left:60px;top:190px;width:440px;height:0}.track::before{content:"";position:absolute;inset:-7px 0;border-radius:7px;background:rgb(255 255 255/.2)}.knob{position:absolute;left:220px;top:0;width:170px;height:170px;margin:-85px;border-radius:50%;background:#35df89}
.count{position:absolute;left:580px;top:96px;font:750 150px/1 B;letter-spacing:-.05em;font-variant-numeric:tabular-nums}.count+p{position:absolute;left:588px;top:250px;font:600 38px I;color:#d9ddd7}
.gift{position:absolute;top:36px;width:432px;height:308px;padding:34px;border:5px solid rgb(255 255 255/.24);border-radius:32px}.gift svg{width:96px;height:96px;fill:none;stroke:#35df89;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round;display:block}.gift b{display:block;margin-top:14px;font:750 47px/1 B;letter-spacing:-.03em}.gift p{margin-top:12px;font:560 30px/1.25 I;color:#d9ddd7}
.tap{position:absolute;left:480px;top:190px;width:210px;height:210px;margin:-105px;border-radius:50%;background:rgb(255 255 255/.14)}.ring{position:absolute;left:480px;top:190px;width:210px;height:210px;margin:-105px;border-radius:50%;border:10px solid #35df89}
.day{position:absolute;top:66px;width:115px;height:184px;border-radius:30px;background:rgb(255 255 255/.1);display:grid;place-items:center;align-content:center;gap:10px;font:650 38px/1 I;color:#d9ddd7}.day i{font:750 52px/1 B;letter-spacing:-.03em}.day[data-on="1"]{background:#35df89;color:#141b17}
#finger{width:120px;height:120px;margin:-60px;border-radius:50%;background:rgb(255 255 255/.5);border:6px solid #fff;box-shadow:0 10px 40px rgb(0 0 0/.35)}
#source{left:72px;top:1470px;font:600 30px I;color:#fff;text-shadow:0 0 14px #141b17,0 0 4px #141b17}
#end{left:72px;top:540px}#end strong{display:inline-block;padding:30px 46px 36px;border-radius:32px;background:#35df89;color:#141b17;font:750 88px/1 B;letter-spacing:-.035em}#end p{margin-top:22px;font:650 44px I;color:#fff;text-shadow:0 0 18px #141b17}#brand{left:72px;top:1350px}#brand svg{width:300px;height:auto;display:block}</style>
<body><img id="full"><div id="shade"></div><div id="window"><img id="pic"><div id="game" class="ch" data-view="ride"><div class="ch-hit"></div><div class="ch-top"><div class="ch-thread"><i></i><b></b></div><p class="ch-score"><span id="points"></span> <span id="factor" class="ch-factor"></span></p></div><div class="ch-pops" id="pops"></div></div></div>
${shots.map(s => `<h1 id="t${s.i}">${lines(s.title)}</h1>`).join("")}
<div id="control"><div id="c-lichter"><div class="track"><span class="knob"></span></div><span class="count"></span><p>Lichter</p></div>
<div id="c-wahl">${shots.find(s => s.name === "wahl").log[0].offer.map((g, i) => `<div class="gift" data-gift="${g}" style="left:${36 + i * 456}px"><svg viewBox="0 0 48 48"><path d="${signs[g]}"/></svg><b>${gifts[g].name}</b><p>${gifts[g].text}</p></div>`).join("")}</div>
<div id="c-sprung"><span class="tap"></span><span class="ring"></span></div>
<div id="c-tag">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d, i) => `<span class="day" style="left:${37 + i * 128.5}px">${d}<i>${4 + i}</i></span>`).join("")}</div></div>
<div id="finger"></div><p id="source">${BOOK.quelle}</p><div id="brand">${logo}</div><div id="end"><strong>${BOOK.schluss.adresse}</strong><p>${BOOK.schluss.zeile}</p></div>`;
/** Runs in the page: every picture is a function of its number. */
function film({ shots, last }) {
  const $ = id => document.getElementById(id), part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), out = v => 1 - (1 - v) ** 4, soft = v => v * v * (3 - 2 * v), show = (id, on) => { $(id).style.visibility = on ? "visible" : "hidden"; }, number = new Intl.NumberFormat("de-CH"), day = s => s.name.startsWith("tag");
  const words = e => e.type === "near" ? [`Knapp! +${e.points}`, "good"] : e.type === "jump" ? [`Sprung! +${e.points}`, "good"] : e.type === "carton" ? [`+${e.points}`, "plain"] : null;
  // a thumb is softer than a robot
  for (const s of shots) { let x = 0; s.thumb = s.log.map(l => x += (l.x - x) * .28); }
  const picture = async (img, src) => { if (img.getAttribute("src") !== src) { img.src = src; await img.decode(); } };
  window.draw = async n => {
    const s = shots.find(x => n >= x.from && n < x.from + x.count), k = n - s.from, t = k / 30, now = s.log[k]; document.body.dataset.full = s.full ? 1 : 0;
    show("full", s.full); show("shade", s.full); $("shade").style.opacity = s.i ? .72 : 1; show("window", !s.full); show("control", !s.full); await picture($(s.full ? "full" : "pic"), `/${s.name}/${String(k).padStart(4, "0")}.jpg`);
    // the picture pushes in a little on every cut, so that the beat can be seen
    const push = 1 + .05 * (1 - out(part(t, 0, .4))) * (s.i ? 1 : 0); $("full").style.transform = `scale(${push})`; $("pic").style.transform = `scale(${push})`;
    for (const x of shots) { const on = x === s, again = day(x) && x.name !== "tag1"; $(`t${x.i}`).style.visibility = on ? "visible" : "hidden"; if (on) [...$(`t${x.i}`).children].forEach((line, j) => { const v = !x.i || again ? 1 : out(part(t, j * .07 - .12, j * .07 + .2)); line.style.opacity = Math.min(1, v * 1.6); line.style.transform = `translateY(${(1 - v) * 46}px)`; }); }
    if (!s.full) {
      const g = $("game"), share = now.thread / now.full; g.style.setProperty("--thread", share); g.dataset.low = now.thread < 25; $("points").textContent = number.format(now.points); $("factor").textContent = `×${now.factor}`; $("factor").dataset.on = now.factor > 1;
      const pops = []; for (let j = Math.max(0, k - 28); j <= k; j++) for (const e of s.log[j].events) { const w = words(e); if (w) pops.push([w, (k - j) / 28]); }
      $("pops").innerHTML = pops.slice(-1).map(([[w, kind], u]) => { const v = out(part(u, 0, .2)); return `<span data-kind="${kind}" style="opacity:${Math.min(v, 1 - part(u, .65, 1))};transform:translateY(${(1 - v) * 26 - part(u, .6, 1) * 46}px) scale(${.7 + .3 * v})">${w}</span>`; }).join("");
    }
    for (const c of ["lichter", "wahl", "sprung", "tag"]) show(`c-${c}`, c === "tag" ? day(s) : s.name === c);
    let finger = null; const press = at => { const d = Math.abs(t - at); return d < .12 ? .8 + d / .12 * .2 : 1; };
    if (s.name === "lichter") { const x = s.thumb[k] * 165, c = $("c-lichter"); c.querySelector(".knob").style.transform = `translateX(${x}px)`; const e = c.querySelector(".count"); e.textContent = now.taken - s.log[0].taken; finger = [60 + 60 + 220 + x, 1330, .94]; }
    if (s.name === "wahl") { const at = s.log.findIndex(l => l.events.some(e => e.type === "picked")) / 30, v = soft(part(t, .15, at - .12)); for (const e of $("c-wahl").children) { const on = e.dataset.gift === "spool" && t >= at; e.style.borderColor = on ? "#35df89" : ""; e.style.background = on ? "rgb(53 223 137/.16)" : ""; e.style.opacity = t >= at && !on ? .35 : 1; e.style.transform = on ? `scale(${1 + .05 * (1 - part(t, at, at + .3))})` : ""; } finger = [540 + 330 * v + 14 * Math.sin(t * 2), 1500 - 260 * v, press(at)]; }
    if (s.name === "sprung") { const at = s.log.findIndex(l => l.events.some(e => e.type === "hop")) / 30, u = part(t, at, at + .5), c = $("c-sprung"), r = c.querySelector(".ring"); r.style.opacity = t < at ? 0 : 1 - u; r.style.transform = `scale(${1 + out(u) * .75})`; const pad = c.querySelector(".tap"); pad.style.background = t >= at && u < .7 ? "#35df89" : ""; pad.style.transform = `scale(${press(at)})`; const v = soft(part(t, 0, at - .05)), away = soft(part(t, at + .25, at + .7)); finger = [540 + (1 - v) * 90 + away * 70, 1330 + (1 - v) * 70 + away * 60, press(at)]; }
    if (day(s)) { const i = +s.name.slice(3) - 1; [...$("c-tag").children].forEach((e, j) => { e.dataset.on = j === i ? 1 : 0; e.style.transform = j === i ? `translateY(${-14 * (1 - out(part(t, 0, .3)))}px)` : ""; }); const x = j => 60 + 37 + 57 + j * 128.5, v = soft(part(t, .32, .6)); finger = [x(i) + (i < 3 ? v : 0) * 128.5, 1140 + 296, t < .1 ? .84 : 1]; }
    show("finger", finger); if (finger) { $("finger").style.left = `${finger[0]}px`; $("finger").style.top = `${finger[1]}px`; $("finger").style.transform = `scale(${finger[2]})`; }
    show("source", s.name === "detail" || s.name === "ziel"); show("end", s.name === "ziel"); show("brand", s.name === "ziel"); if (s.name === "ziel") { const a = out(part(t, .6, 1)); $("end").style.opacity = a; $("end").style.transform = `translateY(${(1 - a) * 60}px) scale(${1 + .03 * Math.max(0, Math.sin((t - 1.2) * Math.PI / .6)) * (t > 1.2)})`; $("end").style.transformOrigin = "0 50%"; $("brand").style.opacity = out(part(t, .3, .7)); }
  };
}
(async () => {
  fs.mkdirSync(out, { recursive: true }); const at = name => shots.find(s => s.name === name);
  fs.writeFileSync(path.join(out, "takt.json"), JSON.stringify({ ende: total / FPS, schnitte: shots.map(s => s.from / FPS), namen: shots.map(s => s.name), wahl: at("wahl").log.findIndex(l => l.events.some(e => e.type === "picked")) / FPS, ereignisse: shots.flatMap(s => s.log.flatMap((l, k) => l.events.map(e => ({ ...e, t: (s.from + k) / FPS, szene: s.name })))), tempo: shots.flatMap(s => s.log.map(l => l.speed * (BOOK.bilder[s.name].tempo ?? 1))) }));
  const server = http.createServer((q, s) => { if (q.url === "/") { s.setHeader("content-type", "text/html"); return s.end(html); } const f = path.join(from, path.normalize(q.url)); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } fs.createReadStream(f).pipe(s); }); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const browser = await chromium.launch(), frames = only.length ? only.map(s => Math.round(s * FPS)) : Array.from({ length: version === "a" ? total : shots[0].count }, (_, i) => i); let next = 0;
  await Promise.all(Array.from({ length: only.length ? 2 : 3 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); page.on("pageerror", e => { console.error(e.message); process.exit(1); });
    await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.evaluate(() => document.fonts.ready); await page.evaluate(`(${film})(${JSON.stringify({ shots, last: total })})`);
    while (next < frames.length) { const n = frames[next++]; await page.evaluate(i => draw(i), n); await page.screenshot({ path: path.join(out, `${String(n).padStart(4, "0")}.jpg`), type: "jpeg", quality: 96 }); }
  }));
  await browser.close(); server.close(); console.log("BILD", version, frames.length, "Bilder,", total / FPS, "s");
})();
