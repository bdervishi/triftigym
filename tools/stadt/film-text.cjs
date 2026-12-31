// Titles and end card of the reel as transparent pictures. usage: node film-text.cjs <folder> [seconds ...]
// Instagram covers the top 220 and the bottom 420 pixels and a strip on the right, so everything important stays between them.
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const root = path.join(__dirname, "../.."), [out, ...only] = process.argv.slice(2), FILM = JSON.parse(fs.readFileSync(path.join(__dirname, "film.json"), "utf8")), FPS = 30;
if (!out) { console.error("usage: node film-text.cjs <folder> [seconds ...]"); process.exit(1); }
const font = (family, file) => `@font-face{font-family:${family};font-weight:200 800;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(root, "node_modules/@fontsource-variable", file)).toString("base64")})}`;
const logo = fs.readFileSync(path.join(root, "public/branding/gymora-logo.svg"), "utf8").replaceAll("#19232b", "#f8f9f5");
let clock = 0; const shots = FILM.film.map((name, i) => { const shot = { i, ...FILM.bilder[name], from: clock }; clock += shot.sekunden; return shot; }), end = clock, card = shots.at(-1).from + shots.at(-1).schluss;
const lines = text => text.split("|").map(line => `<span>${line.replace(/\*(.+)\*/, "<b>$1</b>")}</span>`).join("");
const html = `<!doctype html><meta charset="utf-8"><style>${font("B", "bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")}${font("I", "instrument-sans/files/instrument-sans-latin-wght-normal.woff2")}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;color:#fff;overflow:hidden;font-family:I}body>*{position:absolute}
#shade{inset:0 0 auto;height:860px;background:linear-gradient(rgb(20 27 23/.80),rgb(20 27 23/.62) 45%,rgb(20 27 23/0))}
h1{left:80px;top:262px;font:745 112px/1.02 B;letter-spacing:-.04em}h1 span{display:block}h1 b{font-weight:inherit;color:#35df89}
#source{left:80px;top:1438px;font:560 29px I;text-shadow:0 0 14px #141b17,0 0 4px #141b17}
#thumb{left:180px;top:1210px;width:190px;height:190px;border-radius:50%;border:5px solid rgb(255 255 255/.75);background:rgb(20 27 23/.35)}#thumb i{position:absolute;left:47px;top:47px;width:86px;height:86px;border-radius:50%;background:#fff}
#card{inset:0;background:#141b17}#card>*{position:absolute;left:80px}#card div{top:300px}#card div svg{display:block;width:300px;height:auto}#card h2{top:560px;font:750 168px/.94 B;letter-spacing:-.045em}#card h2 span{display:block}
#card strong{top:960px;padding:26px 40px 30px;border-radius:26px;background:#35df89;color:#141b17;font:720 66px/1 B;letter-spacing:-.025em}#card p{top:1130px;font:600 44px/1.35 I}#card small{top:1196px;font:500 38px/1.35 I;color:#b9c4bb}#card em{top:1438px;font:500 29px I;color:#b9c4bb}</style>
<div id="shade"></div>${shots.map(s => `<h1 id="t${s.i}">${lines(s.text)}</h1>`).join("")}<div id="thumb"><i></i></div><p id="source">${FILM.quelle}</p>
<div id="card"><div>${logo}</div><h2>${lines(FILM.schluss.titel)}</h2><strong>${FILM.schluss.adresse}</strong><p>${FILM.schluss.zeile}</p><small>${FILM.schluss.klein}</small><em>${FILM.quelle}</em></div>`;
/** Runs in the page: every picture is a function of the time. */
function film({ shots, card }) {
  const $ = id => document.getElementById(id), part = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), out = v => 1 - (1 - v) ** 3, soft = v => v * v * (3 - 2 * v);
  window.draw = t => {
    for (const s of shots) { const leave = s.schluss ? card : s.from + s.sekunden; [...$(`t${s.i}`).children].forEach((line, k) => { const a = s.from + (s.i ? .12 : -.6) + k * .12, v = out(part(t, a, a + .42)); line.style.opacity = t >= s.from && t < leave ? v : 0; line.style.transform = `translateY(${(1 - v) * 54}px)`; }); }
    const thumb = shots.find(s => s.daumen), k = part(t, thumb.from + .1, thumb.from + .4) * (t < thumb.from + thumb.sekunden), u = t - thumb.from; $("thumb").style.opacity = k; $("thumb").firstChild.style.transform = `translate(${Math.sin(u * 1.7) * 14}px,${-34 * out(part(u, .3, .8))}px)`;
    // The end card opens as a circle from the green friend on the square.
    const open = soft(part(t, card, card + .55)); $("card").style.clipPath = `circle(${open * 2100}px at 615px 1310px)`; $("card").style.opacity = open > 0 ? 1 : 0;
    [...$("card").children].forEach((node, i) => { const v = out(part(t, card + .3 + i * .1, card + .72 + i * .1)); node.style.opacity = v; node.style.transform = `translateY(${(1 - v) * 40}px)`; });
  };
}
(async () => {
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, "takt.json"), JSON.stringify({ ende: end, schnitte: shots.map(s => s.from), karte: card }));
  const browser = await chromium.launch(), frames = only.length ? only.map(s => Math.round(s * FPS)) : Array.from({ length: Math.round(end * FPS) }, (_, i) => i); let next = 0;
  await Promise.all(Array.from({ length: only.length ? 1 : 2 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } }); page.on("pageerror", e => { console.error(e.message); process.exit(1); });
    await page.setContent(html); await page.evaluate(() => document.fonts.ready); await page.evaluate(`(${film})(${JSON.stringify({ shots, card })})`);
    while (next < frames.length) { const n = frames[next++]; await page.evaluate(t => draw(t), n / FPS); await page.screenshot({ path: path.join(out, `${String(n).padStart(4, "0")}.png`), omitBackground: true }); }
  }));
  await browser.close(); console.log("TEXT", frames.length, "Bilder,", end, "s");
})();
