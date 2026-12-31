// Instagram stories for the daily puzzle: the thread gets lost once, solves the board and then leads to the link sticker.
// "spiel" introduces the game, "samstag" stops at a fork and asks left or right, for the bigger board at the weekend.
// usage: node story.cjs <spiel|samstag> <folder for NNNN.png and takt.json> [seconds, seconds ...]      then: ton.py <film> <out.wav> <folder>/takt.json
// A link sticker stays on screen for the whole story, so the strip from 1420 to 1570 is kept free throughout.
// Puzzles 100163 and 101223 belong to days in the years 2301 and 2304, so the films give no solution away.
const fs = require("fs"), path = require("path"), { chromium } = require("playwright");
const root = path.join(__dirname, "../.."), [name, out, ...only] = process.argv.slice(2), FPS = 30;
const FILMS = {
spiel: { end: 12, sub: "Jeden Tag ein neues Rätsel", texts: { a: "Ein Faden.|Alle Felder.", b: "Sackgasse!", c: "Noch mal.", d: "*Geschafft.*", e: "Schaffst du|es *schneller?*" }, size: 6, stops: [9, 16, 3, 7, 20, 30, 34, 25], walls: [[6, 12], [9, 10]], keep: 13,
  solution: [9, 15, 21, 22, 23, 17, 16, 10, 11, 5, 4, 3, 2, 1, 0, 6, 7, 8, 14, 20, 19, 13, 12, 18, 24, 30, 31, 32, 33, 34, 35, 29, 28, 27, 26, 25],
  wrong: [9, 15, 21, 22, 23, 17, 16, 10, 11, 5, 4, 3, 2, 8, 14, 13, 7, 1, 0, 6] },
// To the right of field 25 there is no solution, the only one goes left.
samstag: { end: 16, sub: "Am Wochenende mit 7 × 7 Feldern", texts: { a: "Ein Faden.|49 Felder.", q: "Links oder|rechts?", r: "Rechts!", b: "Sackgasse!", c: "Also links.", d: "*Geschafft.*", e: "Heute ist das|Rätsel *grösser.*" }, size: 7,
  stops: [36, 40, 43, 21, 32, 14, 1, 6, 33, 10], walls: [[18, 25], [4, 5], [2, 9]], keep: 22, ask: 3,
  solution: [36, 37, 38, 39, 40, 41, 48, 47, 46, 45, 44, 43, 42, 35, 28, 21, 22, 29, 30, 31, 32, 25, 24, 23, 16, 9, 8, 15, 14, 7, 0, 1, 2, 3, 4, 11, 12, 5, 6, 13, 20, 27, 34, 33, 26, 19, 18, 17, 10],
  wrong: [36, 37, 38, 39, 40, 41, 48, 47, 46, 45, 44, 43, 42, 35, 28, 21, 22, 29, 30, 31, 32, 25, 26, 19, 12, 11, 18, 17, 16, 15, 8, 7, 14] } };
const FILM = FILMS[name]; if (!FILM || !out) { console.error("usage: node story.cjs <spiel|samstag> <folder> [seconds ...]"); process.exit(1); }
const font = (family, file) => `@font-face{font-family:${family};font-weight:200 800;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(root, "node_modules/@fontsource-variable", file)).toString("base64")})}`;
const logo = fs.readFileSync(path.join(root, "public/branding/gymora-logo.svg"), "utf8").replace(/id="on-dark" fill="#19232b"/, 'fill="#f5f8f7"');

/** Runs in the page. Everything is a function of the time, so every picture can be drawn on its own. */
function film({ size, stops, walls, keep, solution, wrong, ask = 0 }) {
  const U = 900 / size, K = U / 150, X = 90, Y = 560, NS = "http://www.w3.org/2000/svg", $ = id => document.getElementById(id);
  const at = cell => [X + U * (cell % size + .5), Y + U * (Math.floor(cell / size) + .5)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), part = (t, a, b) => clamp((t - a) / (b - a));
  const soft = v => v * v * (3 - 2 * v), out = v => 1 - (1 - v) ** 3, back = v => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2;
  const add = (tag, attributes, parent) => { const node = document.createElementNS(NS, tag); for (const key in attributes) node.setAttribute(key, attributes[key]); parent.append(node); return node; };
  // Time at which the ball reaches each field: first attempt, way back, second attempt that gets quicker.
  // With a question the ball waits at the fork before it takes the wrong way.
  const step = ask ? .1 : .125, first = wrong.map((_, i) => .75 + i * step + (i >= keep ? ask : 0)), fork = ask ? first[keep - 1] : 99, stuck = first.at(-1), turn = stuck + .75, again = turn + .5;
  const second = []; let clock = again, pace = .15;
  for (let i = keep; i < solution.length; i++) { clock += pace; second.push(clock); pace = Math.max(.1, pace - .004); }
  const done = clock, go = done + 1.05, there = go + 1.15;
  const along = (times, t) => { let i = 0; while (i < times.length - 1 && times[i + 1] <= t) i++; return i === times.length - 1 ? i : i + clamp(1 - (times[i + 1] - t) / Math.min(.15, times[i + 1] - times[i])); };
  const cells = solution.map((_, cell) => { const [x, y] = at(cell); return { cell, x, y, node: add("rect", { x: -69, y: -69, width: 138, height: 138, rx: 26 }, $("fields")) }; });
  const bars = walls.map(([a, b]) => { const [ax, ay] = at(a), [bx, by] = at(b), flat = ax === bx, x = (ax + bx) / 2, y = (ay + by) / 2; return { x, y, node: add("line", flat ? { x1: -62, x2: 62 } : { y1: -62, y2: 62 }, $("walls")) }; });
  const marks = stops.map((cell, i) => { const [x, y] = at(cell), node = add("g", {}, $("stops")), last = i === stops.length - 1;
    last ? add("path", { d: "M -46 -57 H 46 V 57 L 23 40 L 0 57 L -23 40 L -46 57 Z" }, node) : add("circle", { r: 47 }, node);
    add("text", { y: last ? 19 : 22 }, node).textContent = i + 1; return { x, y, node, last }; });
  const arrows = ask ? [-1, 1].map(side => ({ side, x: at(wrong[keep - 1] + side)[0], y: at(wrong[keep - 1])[1], node: add("path", { d: `M ${-15 * side} -32 L ${17 * side} 0 L ${-15 * side} 32`, fill: "none", stroke: "#141b17", "stroke-width": 17, "stroke-linecap": "round", "stroke-linejoin": "round" }, $("arrows")) })) : [];
  // The thread after the puzzle: one loop, then down to the place of the link sticker.
  const curve = add("path", { d: "M -110 1000 C 150 760 380 800 490 1000 C 600 1200 880 1240 900 1050 C 916 890 690 860 600 1030 C 550 1125 540 1260 540 1480", fill: "none", stroke: "none" }, $("thread").parentNode), long = curve.getTotalLength();
  const POINTS = 420, goal = Array.from({ length: POINTS }, (_, i) => { const p = curve.getPointAtLength(long * i / (POINTS - 1)); return [p.x, p.y]; });
  const spot = (way, place) => { const i = Math.min(way.length - 1, Math.floor(place)), [ax, ay] = at(way[i]), [bx, by] = at(way[Math.min(way.length - 1, i + 1)]), f = place - i; return [ax + (bx - ax) * f, ay + (by - ay) * f]; };
  const from = Array.from({ length: POINTS }, (_, i) => spot(solution, (solution.length - 1) * i / (POINTS - 1)));
  const [gx, gy] = at(stops.at(-1)), reach = Math.max(...cells.map(c => Math.hypot(c.x - gx, c.y - gy)));
  const line = (id, show) => { const node = $(id); node.style.opacity = show; };
  const words = (id, t, a, b) => [...$(id).children].forEach((word, i) => { const enter = a < 0 ? 1 : back(part(t, a + i * .06, a + i * .06 + .38)), leave = part(t, b, b + .16); word.style.opacity = Math.min(a < 0 ? 1 : part(t, a + i * .06, a + i * .06 + .12), 1 - leave); word.style.transform = `translateY(${(1 - enter) * 70 - leave * 34}px)`; });
  let look = [0, 1];
  window.draw = t => {
    const way = t < again ? wrong : solution;
    const place = t < turn ? along(first, t) : t < again ? wrong.length - 1 - (wrong.length - keep) * soft(part(t, turn, again)) : along([again, ...second], t) + keep - 1;
    const morph = part(t, go, there), head = Math.floor(place), shake = t > stuck && t < turn ? Math.sin((t - stuck) * 46) * 9 * (1 - part(t, stuck, stuck + .42)) : 0;
    let points = way.slice(0, head + 1).map(at); points.push(spot(way, place));
    if (morph > 0) points = from.map(([x, y], i) => { const m = soft(clamp(morph * 1.45 - .45 * (1 - i / POINTS))), swell = Math.sin(Math.PI * m) * 46 * Math.sin(i / 17 + t * 5); return [x + (goal[i][0] - x) * m + swell * .5, y + (goal[i][1] - y) * m + swell]; });
    let [bx, by] = points.at(-1); bx += shake;
    if (morph === 0) points[points.length - 1] = [bx, by];
    $("thread").setAttribute("d", "M " + points.map(p => p.map(v => v.toFixed(1)).join(" ")).join(" L ") + (points.length === 2 && place === 0 ? ` L ${bx} ${by}` : ""));
    $("thread").setAttribute("stroke-width", 69 * K + (48 - 69 * K) * soft(morph));
    // A light runs through the finished thread.
    const shine = part(t, done + .05, done + .85), length = $("thread").getTotalLength();
    $("shine").setAttribute("d", $("thread").getAttribute("d")); $("shine").style.opacity = shine > 0 && shine < 1 ? .95 : 0;
    $("shine").setAttribute("stroke-dasharray", `260 ${length * 2}`); $("shine").setAttribute("stroke-dashoffset", 260 - (length + 260) * soft(shine)); $("shine").setAttribute("stroke-width", 69 * K);
    const asking = part(t, fork + .1, fork + .3) * (1 - part(t, fork + ask - .15, fork + ask)), glance = Math.sin((t - fork) * 4.2);
    const laid = new Map(way.slice(0, head + 1).map((cell, i) => [cell, i])), dead = part(t, stuck, stuck + .12) * (1 - part(t, turn, turn + .2));
    cells.forEach(({ cell, x, y, node }) => {
      const away = back(1 - part(t, go + Math.hypot(x - gx, y - gy) / reach * .4, go + Math.hypot(x - gx, y - gy) / reach * .4 + .3)), press = laid.has(cell) && t < go ? 1 - .1 * Math.exp(-Math.max(0, place - laid.get(cell)) * 1.1) : 1;
      node.setAttribute("transform", `translate(${x} ${y}) scale(${Math.max(0, away * press * K)})`);
      const side = asking > 0 ? arrows.find(a => a.x === x && a.y === y) : 0;
      // Fields that stay empty light up when the way is blocked: that is the rule in one picture.
      node.setAttribute("fill", laid.has(cell) ? "#1f4a34" : side ? `color-mix(in srgb, #222e27, #35df89 ${asking * (62 + 38 * clamp(glance * side.side * 2, -1))}%)` : dead > 0 ? `color-mix(in srgb, #222e27, #5d6e64 ${dead * 100}%)` : "#222e27");
    });
    arrows.forEach(({ side, x, y, node }) => node.setAttribute("transform", `translate(${x + side * 7 * clamp(glance * side * 2)} ${y}) scale(${Math.max(0, back(asking)) * K * (asking > 0)})`));
    bars.forEach(({ x, y, node }) => node.setAttribute("transform", `translate(${x} ${y}) scale(${Math.max(0, 1 - part(t, go, go + .25)) * K})`));
    marks.forEach(({ x, y, node, last }, i) => { const reached = way.indexOf(stops[i]) <= place + .001 && t > .7, since = reached ? place - way.indexOf(stops[i]) : 9, pop = last ? (t > done ? 1 + .34 * Math.sin(Math.PI * part(t, done, done + .45)) : 1) : 1 + .22 * Math.max(0, 1 - since / 1.6) * (reached ? 1 : 0);
      node.setAttribute("transform", `translate(${x} ${y}) scale(${Math.max(0, pop * back(1 - part(t, go + i * .03, go + .25 + i * .03))) * K})`); });
    // Ball: looks where it goes, looks around in the dead end, looks at the link in the end.
    const ahead = morph > 0 ? [points.at(-1)[0] - points.at(-9)[0], points.at(-1)[1] - points.at(-9)[1]] : (() => { const [ax, ay] = spot(way, Math.max(0, place - .5)), [cx, cy] = spot(way, Math.min(way.length - 1, place + .5)); return [cx - ax, cy - ay]; })(), size2 = Math.hypot(...ahead) || 1;
    look = ahead.map(v => v / size2);
    if (t < .7) look = [Math.sin(t * 9) * .5, .8]; if (t > stuck + .1 && t < turn) { const a = (t - stuck) * 11; look = [Math.cos(a) * .9, Math.sin(a) * .7]; } if (t >= turn && t < again) look = look.map(v => -v);
    if (t > fork && t < fork + ask) look = [clamp(glance * 2, -1), 0];
    if (t > there) look = [0, 1];
    const hop = t < .7 ? Math.abs(Math.sin(t * 6.5)) * 13 : t > there + .1 ? Math.abs(Math.sin((t - there - .1) * 4.2)) * 26 : 0, hidden = t > done && t < go ? back(1 - part(t, done, done + .2)) : t >= go ? back(part(t, go, go + .35)) : 1;
    const room = K + (1 - K) * soft(morph), squash = t > there + .1 ? 1 - .1 * Math.max(0, 1 - hop / 7) : 1;
    $("ball").setAttribute("transform", `translate(${bx} ${by - (t < .7 ? hop : -hop)}) scale(${Math.max(0, hidden) * (2 - squash) * room} ${Math.max(0, hidden) * squash * room})`);
    const blink = [there + 1.1, there + 2.3].some(b => t > b && t < b + .12) ? .12 : 1;
    $("eye").setAttribute("transform", `translate(${look[0] * 17} ${look[1] * 17}) scale(1 ${blink})`); $("pupil").setAttribute("cx", look[0] * 8); $("pupil").setAttribute("cy", look[1] * 8);
    words("a", t, -1, ask ? fork : stuck); if (ask) { words("q", t, fork + .13, fork + ask - .15); words("r", t, fork + ask, stuck); } words("b", t, stuck + .13, turn + .12); words("c", t, again + .06, done); words("d", t, done + .15, go); words("e", t, go + .35, 99);
    const seconds = Math.floor(clamp(t, .7, done) - .7), bar = 1 - part(t, go, go + .2); $("time").textContent = `0:${String(seconds).padStart(2, "0")}`; $("clock").style.opacity = bar;
    $("time").style.color = t > done ? "#35df89" : "#fff";
    [["sub", 1.0], ["free", 1.15], ["logo", 1.3]].forEach(([id, wait]) => { const v = out(part(t, go + wait, go + wait + .4)); line(id, v); $(id).style.transform = `translateY(${(1 - v) * 30}px)`; });
  };
  return { ...(ask && { frage: fork }), schritte: [...first.slice(1), ...second], weg: keep - 1, falsch: wrong.length - 1, klemmt: stuck, zurueck: turn, nochmal: again, fertig: done, los: go, da: there };
}

const html = `<!doctype html><meta charset="utf-8"><style>${font("B", "bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")}${font("I", "instrument-sans/files/instrument-sans-latin-wght-normal.woff2")}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;background:#141b17;color:#fff;overflow:hidden;font-family:I}
h1{position:absolute;left:129px;right:60px;bottom:1462px;font:740 108px/1 B;letter-spacing:-.04em}h1 span{display:block;will-change:transform}h1 b{font-weight:inherit;color:#35df89}
#clock{position:absolute;left:135px;right:135px;top:1312px;display:flex;justify-content:space-between;align-items:baseline;font:600 38px I;color:#b9c4bb}#time{font:720 64px B;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
svg.board{position:absolute;inset:0}text{font:750 64px B;text-anchor:middle;fill:#141b17}#stops circle,#stops path{fill:#f8f9f5}#walls line{stroke:#fff;stroke-width:17;stroke-linecap:round}
.end{position:absolute;left:135px;right:135px}#sub{top:492px;font:600 44px/1.3 I}#free{top:552px;font:500 40px/1.3 I;color:#b9c4bb}#logo{top:1600px;text-align:center}#logo svg{width:260px;height:auto}</style>
${Object.entries(FILM.texts).map(([id, text]) => `<h1 id="${id}">${text.split("|").map(line => `<span>${line.replace(/\*(.+)\*/, "<b>$1</b>")}</span>`).join("")}</h1>`).join("")}
<svg class="board" viewBox="0 0 1080 1920" width="1080" height="1920"><g transform="translate(54 -14) scale(.9)"><g id="fields"></g><path id="thread" fill="none" stroke="#35df89" stroke-linecap="round" stroke-linejoin="round"/><path id="shine" fill="none" stroke="#fff" stroke-width="69" stroke-linecap="round" stroke-linejoin="round"/><g id="walls"></g><g id="stops"></g><g id="arrows"></g>
<g id="ball"><circle r="58" fill="#35df89" stroke="#141b17" stroke-width="8"/><g id="eye"><circle r="27" fill="#fff"/><circle id="pupil" r="13" fill="#141b17"/></g></g></g></svg>
<div id="clock"><span>Der grüne Faden</span><span id="time">0:00</span></div>
<p class="end" id="sub">${FILM.sub}</p><p class="end" id="free">Kostenlos und ohne Anmeldung</p><div class="end" id="logo">${logo}</div>`;

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), frames = only.length ? only.map(s => Math.round(s * FPS)) : Array.from({ length: FILM.end * FPS }, (_, i) => i);
  let next = 0;
  await Promise.all(Array.from({ length: 3 }, async (_, worker) => {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    page.on("pageerror", error => { console.error(error.message); process.exit(1); });
    await page.setContent(html); await page.evaluate(() => document.fonts.ready);
    const beat = await page.evaluate(`(${film})(${JSON.stringify(FILM)})`);
    if (!worker) { fs.writeFileSync(path.join(out, "takt.json"), JSON.stringify({ ende: FILM.end, ...beat })); console.log(JSON.stringify({ ...beat, schritte: beat.schritte.length })); }
    while (next < frames.length) { const frame = frames[next++]; await page.evaluate(t => draw(t), frame / FPS); await page.screenshot({ path: path.join(out, `${String(frame).padStart(4, "0")}.png`) }); }
  }));
  await browser.close();
})();
