// Link previews (1200 x 630) and home-screen icons. Run: node tools/vorschau/vorschau.cjs  (needs Playwright with Chromium)
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "../.."), out = path.join(root, "public/vorschau");
const data = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(root, file)).toString("base64")}`;
const font = name => data(`node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, "font/woff2");
const scene = name => data(`public/szenen/${name}.webp`, "image/webp");
const logo = fs.readFileSync(path.join(root, "public/branding/gymora-logo.svg"), "utf8"), icon = fs.readFileSync(path.join(root, "public/branding/gymora-icon.svg"), "utf8");
const css = `@font-face{font-family:D;src:url(${font("bricolage-grotesque")});font-weight:200 800}@font-face{font-family:B;src:url(${font("instrument-sans")});font-weight:400 700}
*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;position:relative;background:#141b17;color:#f8f9f5;font:500 30px/1.35 B}
h1{font:750 88px/.98 D;letter-spacing:-.042em;text-wrap:balance}.logo{position:absolute;left:64px;top:52px;width:250px}.logo svg{width:100%;height:auto;display:block}
.t{position:absolute;left:64px;bottom:58px;width:640px}.t p{margin-top:22px;color:#c9d2cb}.pic{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}`;
const lime = "#35df89";
// Trained days of an example month: the same picture as on the home page.
const days = new Set([1, 3, 6, 8, 10, 13, 15, 17, 20, 22, 24, 27]);
const month = `<div style="position:absolute;right:64px;top:96px;width:430px;display:grid;grid-template-columns:repeat(6,1fr);gap:10px">${Array.from({ length: 30 }, (_, i) => `<i style="display:grid;place-items:center;height:78px;border-radius:16px;font:700 30px D;${days.has(i + 1) ? `background:${lime};color:#141b17` : "background:#26302a;color:#7f8c83"}">${i + 1}</i>`).join("")}</div>`;
const light = (color, x, y, text) => `<div style="position:absolute;left:${x}px;top:${y}px;display:flex;align-items:center;gap:14px;padding:14px 24px 14px 18px;border-radius:99px;background:#fff;color:#141b17;font:650 28px B"><i style="width:24px;height:24px;border-radius:50%;background:${color}"></i>${text}</div>`;
// A finished part of the game's board: field, thread, machines.
const way = "M5 25V5H15V15H25V5H45V25H35V15";
const game = `<svg viewBox="0 0 50 50" style="position:absolute;right:56px;top:55px;width:520px">${Array.from({ length: 25 }, (_, i) => `<rect x="${i % 5 * 10 + .4}" y="${Math.floor(i / 5) * 10 + .4}" width="9.2" height="9.2" rx="1.7" fill="#222e27"/>`).join("")}<path d="${way}" fill="none" stroke="${lime}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>${[[5, 25, 1], [15, 15, 2], [45, 5, 3], [15, 35, 4], [45, 45, 5]].map(([x, y, n]) => `<circle cx="${x}" cy="${y}" r="3.1" fill="#f8f9f5"/><text x="${x}" y="${y + 1.45}" text-anchor="middle" font-family="D" font-weight="750" font-size="4.1" fill="#141b17">${n}</text>`).join("")}<circle cx="35" cy="15" r="3.7" fill="${lime}"/><circle cx="35" cy="13.9" r="1.75" fill="#fff"/><circle cx="35" cy="13.4" r=".85" fill="#141b17"/></svg>`;
const pages = {
  start: `${month}<div class="t"><h1>Ein Abo für viele Studios</h1><p>Guthaben für jedes gültige Training.</p></div>`,
  warteliste: `<img class="pic" src="${scene("flaeche")}" style="object-position:62% 50%"><div style="position:absolute;inset:0;background:linear-gradient(90deg,#141b17 26%,#141b17c9 50%,#141b1700 82%)"></div><div class="t"><h1>Wo willst du trainieren?</h1><p style="width:500px">Nenne dein Wunschstudio. Warteliste für Zürich.</p></div>`,
  rechner: `<style>body{background:${lime};color:#141b17}.t p{color:#1d3a2a}</style><div class="t" style="width:1040px"><h1 style="font-size:104px">Was kostet dich ein Training wirklich?</h1><p style="font-size:34px">Zwei Angaben genügen. Ohne Anmeldung.</p></div>`,
  spiel: `${game}<div class="t" style="width:560px"><h1>Der grüne Faden</h1><p>Jeden Tag ein neues Rätsel. Wie schnell bist du heute?</p></div>`,
  stadt: `<img class="pic" src="${scene("stadt")}" style="object-position:50% 100%"><div style="position:absolute;inset:0;background:linear-gradient(#141b1788,#141b1700 26%),radial-gradient(960px 470px at 12% 100%,#141b17ee 38%,#141b1700)"></div><div class="t" style="width:520px"><h1>Lauf durch Zürich</h1><p>Eine echte Strasse im Browser, zu Fuss oder mit dem Velo.</p></div><small style="position:absolute;right:22px;bottom:16px;font-size:17px;text-shadow:0 0 6px #141b17">Geodaten © swisstopo</small>`,
  partner: `<img class="pic" src="${scene("empfang")}" style="left:auto;right:0;width:520px;object-position:50% 40%"><div class="t" style="width:560px"><h1 style="font-size:80px">Dein Studio im Gymora-Netz</h1><p>Check-in mit dem Handy, Abrechnung im Portal.</p></div>`,
  "live-floor": `<img class="pic" src="${scene("laufband")}"><div style="position:absolute;inset:0;background:linear-gradient(90deg,#141b17 44%,#141b1790 60%,#141b1700 88%)"></div>${light("#2f9e5b", 860, 120, "Frei")}${light("#d24a4a", 930, 262, "Belegt")}${light("#dca11d", 800, 404, "Bald frei")}<div class="t"><h1>Welches Gerät ist frei?</h1><p>Live Floor zeigt es, ohne Gesichter zu erkennen.</p></div>`,
  rundgang: `<div style="position:absolute;right:-90px;top:15px;width:600px;height:600px;border-radius:50%;border:3px solid #3a463e;display:grid;place-items:center"><div style="width:430px;height:430px;border-radius:50%;border:3px solid #57655b;display:grid;place-items:center"><div style="width:250px;height:250px;border-radius:50%;background:${lime};color:#141b17;display:grid;place-items:center;font:750 84px D;letter-spacing:-.05em">360°</div></div></div><div class="t"><h1>Schau dich im Studio um</h1><p>Rundgang direkt im Browser, ohne App.</p></div>`,
};
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const [name, body] of Object.entries(pages)) {
    const mark = name === "rechner" ? logo.replace(/url\(#reward\)|#19232b|#0c9c87|#35df89/g, "#141b17") : logo.replaceAll("#19232b", "#f8f9f5");
    await page.setContent(`<style>${css}</style>${body}<div class="logo">${mark}</div>`); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 84 });
  }
  for (const [file, size] of [["apple-touch-icon.png", 180], ["branding/gymora-icon-192.png", 192]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>*{margin:0}body{width:${size}px;height:${size}px;display:grid;place-items:center;background:#fff}svg{width:86%;height:86%;display:block}</style>${icon}`);
    await page.screenshot({ path: path.join(root, "public", file) });
  }
  await browser.close();
})();
