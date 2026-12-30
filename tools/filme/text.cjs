// Titles over the pictures, as transparent frames. usage: node text.cjs <film> <outdir> <frames a-b[:step]>
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const [film, out, range] = process.argv.slice(2), root = path.join(__dirname, "../.."), spec = JSON.parse(fs.readFileSync(path.join(__dirname, "texte.json"), "utf8"))[film];
if (process.env.WEB) spec.karte = spec.web; // the version for our own pages: no address, nothing that is only true today
const font = (family, file) => `@font-face{font-family:${family};font-weight:200 800;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(root, "node_modules/@fontsource-variable", file)).toString("base64")})}`;
const logo = fs.readFileSync(path.join(root, "public/branding/gymora-logo.svg"), "utf8").replace('fill="#19232b"', 'fill="#f5f8f7"');
const html = `<style>${font("Titel", "bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")}${font("Text", "instrument-sans/files/instrument-sans-latin-wght-normal.woff2")}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;background:transparent;color:#f8f9f5;font-family:Text}
#dunkel{position:absolute;inset:0 0 auto;height:900px;background:linear-gradient(#0b1410ee,#0b1410b8 45%,#0b141000)}
.satz,#karte{position:absolute;left:84px;right:84px;top:236px}.satz h1,#karte h1{font:760 88px/1.06 Titel;letter-spacing:-.028em;text-wrap:balance}
.w{display:inline-block;overflow:hidden;vertical-align:top;padding:4px 0 20px;margin-bottom:-24px}.w>i{display:inline-block;font-style:normal;will-change:transform}
.k{color:#35df89}
#uhr{position:absolute;left:84px;top:576px;display:flex;align-items:center;gap:20px;padding:14px 30px 16px;border-radius:99px;background:#f8f9f5;color:#141b17;font:700 44px/1 Titel;font-variant-numeric:tabular-nums}#uhr:before{content:"";width:20px;height:20px;border-radius:50%;background:#0b6b40}
#klein{position:absolute;left:84px;right:84px;font:500 29px/1.4 Text;color:#f8f9f5;text-wrap:balance;text-shadow:0 0 14px #0b1410,0 0 4px #0b1410}
#klein.ende{right:auto;max-width:912px;padding:9px 24px 12px;border-radius:26px;background:#0b1410c8} /* houses may stand behind the end card */
#karte p{margin-top:26px;font:480 40px/1.38 Text;color:#dbe3dc;text-wrap:balance}#karte b{display:inline-block;margin-top:34px;padding:22px 38px 26px;border-radius:99px;background:#35df89;color:#141b17;font:760 46px/1 Titel;letter-spacing:-.01em}
#logo{position:absolute;left:84px;top:128px;width:330px}#logo svg{display:block;width:100%}</style>
<div id="dunkel"></div><div id="logo">${logo}</div><div id="uhr"></div><div id="klein"></div><div id="karte"><h1></h1><p></p><b></b></div>`;
function setup(spec) {
  const words = text => { let k = false; return text.split(" ").map(w => { if (w.startsWith("*")) k = true; const h = `<span class="w"><i${k ? ' class="k"' : ""}>${w.replaceAll("*", "")}</i></span>`; if (w.endsWith("*")) k = false; return h; }).join(" "); };
  const $ = s => document.querySelector(s), clamp = x => Math.min(1, Math.max(0, x)), out3 = x => 1 - (1 - clamp(x)) ** 3;
  const lines = spec.saetze.map(([a, b, text]) => { const d = document.createElement("div"); d.className = "satz"; d.innerHTML = `<h1>${words(text)}</h1>`; document.body.append(d); return { a, b, d, w: [...d.querySelectorAll("i")] }; });
  $("#karte h1").innerHTML = words(spec.karte[0]); $("#karte p").textContent = spec.karte[1]; if (spec.karte[2]) $("#karte b").textContent = spec.karte[2]; else $("#karte b").style.display = "none"; if (spec.klein) $("#klein").textContent = spec.klein[2];
  const min = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
  window.draw = t => {
    for (const { a, b, d, w } of lines) { const on = t >= a && t < b + .3; d.style.display = on ? "" : "none"; if (!on) continue; const o = clamp((t - b) / .28); d.style.opacity = 1 - o; d.style.transform = `translateY(${-18 * o}px)`; w.forEach((e, i) => { e.style.transform = `translateY(${110 * (1 - out3((t - a - i * .055) / .5))}%)`; }); }
    const e = t - spec.schluss, show = (el, x, y = 24) => { el.style.opacity = out3(x); el.style.transform = `translateY(${y * (1 - out3(x))}px)`; };
    $("#karte").style.display = e > 0 ? "" : "none"; document.querySelectorAll("#karte i").forEach((el, i) => { el.style.transform = `translateY(${110 * (1 - out3((e - i * .055) / .5))}%)`; }); show($("#karte p"), (e - .45) / .5); show($("#karte b"), (e - .75) / .5); show($("#logo"), (e + .1) / .5, 0);
    if (spec.klein) { // sits right under the current sentence, or under the end card
      const k = $("#klein"), last = lines.filter(l => t >= l.a - .02).pop() || lines[0], under = e > 0 ? $(spec.karte[2] ? "#karte b" : "#karte p").getBoundingClientRect().bottom + 26 : 250 + last.d.querySelector("h1").offsetHeight;
      k.classList.toggle("ende", e > 0); k.style.top = `${under}px`; k.style.opacity = e > 0 ? clamp((e - 1) / .4) : t < spec.klein[0] ? 0 : Math.min(clamp((t - Math.max(spec.klein[0], last.a) - .35) / .4), 1 - clamp((t - last.b) / .28));
    } else $("#klein").style.display = "none";
    if (spec.uhr) { const [a, b, ks] = spec.uhr; $("#uhr").style.opacity = clamp((t - a) / .3) * (1 - clamp((t - b) / .3)); let i = ks.findIndex(k => k[0] > t); i = i < 0 ? ks.length : i; const p = ks[Math.max(0, i - 1)], n = ks[Math.min(ks.length - 1, i)], x = n === p ? 0 : clamp((t - p[0]) / (n[0] - p[0])), m = Math.floor(min(p[1]) + (min(n[1]) - min(p[1])) * x); $("#uhr").textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; } else $("#uhr").style.display = "none";
  };
}
(async () => {
  const [, a, b, st] = /^(\d+)-(\d+)(?::(\d+))?$/.exec(range).map(Number); fs.mkdirSync(out, { recursive: true }); const br = await chromium.launch(), all = []; for (let f = a; f <= b; f += st || 1) all.push(f);
  await Promise.all([0, 1, 2].map(async n => { const p = await br.newPage({ viewport: { width: 1080, height: 1920 } }); await p.setContent(html); await p.evaluate(setup, spec); await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all(["760 88px Titel", "480 40px Text"].map(f => document.fonts.load(f))));
    for (let i = n; i < all.length; i += 3) { await p.evaluate(f => window.draw(f / 24), all[i]); await p.screenshot({ path: `${out}/${String(all[i]).padStart(4, "0")}.png`, omitBackground: true }); } }));
  await br.close(); console.log("TEXT", film, all.length);
})();
