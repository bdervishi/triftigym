"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import Link from "next/link";
import { CalendarPlus, Check, Lightbulb, RotateCcw, Share2 } from "lucide-react";
import { WaitlistFields, countVisit } from "@/components/waitlist";
import { clock, duel, isDone, loadRules, packDays, playBill, puzzleDate, puzzleNumber, puzzleSize, unpackDays, type Days, type Puzzle, type Rules } from "@/lib/domain/faden";
import { gameSource, waitlistSource } from "@/lib/domain/origin";
import { EXAMPLE_PLAN } from "@/lib/domain/training-cost";
import { downloadBlob } from "@/lib/download";
import { hasJoined } from "@/lib/joined";
import { calm } from "@/lib/motion";

type Game = { number: number; path: number[]; seconds: number; hints: number };
type Saved = { days: Days; open?: Game };
const KEY = "gymora-faden";
/** Built from tools/faden. Raise v with every new build, because browsers keep the file. */
const RULES = "/spiel/faden.wasm?v=1";
/** The score lives on this device only. Private windows may refuse it: then it lasts until the page is closed. */
function readSaved(): Saved {
  try { const saved = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved; if (saved.days) return saved; } catch { /* first visit */ }
  return { days: {} };
}
const writeSaved = (saved: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* not allowed */ } };

/** Apps like Instagram open links in a browser of their own, which cannot save a calendar file. */
const inApp = () => /Instagram|FBA[NV]|FB_IAB|Barcelona|musical_ly|TikTok|Bytedance|Snapchat|LinkedInApp/i.test(navigator.userAgent);
/** Score that came along in the address from such an app. */
function takeAlong(today: number) {
  const carried = /^#stand=(.+)$/.exec(window.location.hash)?.[1];
  if (!carried) return;
  const saved = readSaved();
  writeSaved({ ...saved, days: { ...unpackDays(carried, today), ...saved.days } });
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

const STEP = 10; // one field in the drawing
const at = (cell: number, size: number) => [cell % size * STEP + STEP / 2, Math.floor(cell / size) * STEP + STEP / 2];
const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] };

function Board({ puzzle, path, done, onPull }: { puzzle: Puzzle; path: number[]; done: boolean; onPull: (target: number, from: number[]) => number[] }) {
  const { size, stops, walls } = puzzle;
  const drag = useRef<{ x: number; y: number; path: number[] } | null>(null);
  const cellAt = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size ? Math.floor(y) * size + Math.floor(x) : -1;
  const place = (event: PointerEvent<SVGSVGElement>) => { const box = event.currentTarget.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width * size, y: (event.clientY - box.top) / box.height * size }; };
  function down(event: PointerEvent<SVGSVGElement>) {
    if (done) return;
    const { x, y } = place(event), cell = cellAt(x, y);
    if (cell < 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x, y, path: onPull(cell, path) };
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const last = drag.current;
    if (!last || done) return;
    const { x, y } = place(event);
    // A quick finger skips fields: walk the line between two reports.
    const parts = Math.max(1, Math.ceil(Math.hypot(x - last.x, y - last.y) * 5));
    let way = last.path;
    for (let part = 1; part <= parts; part++) {
      const cell = cellAt(last.x + (x - last.x) * part / parts, last.y + (y - last.y) * part / parts), seen = way.indexOf(cell);
      // Crossing an old part of the thread by accident must not undo it.
      if (cell >= 0 && cell !== way[way.length - 1] && (seen < 0 || seen >= way.length - 3)) way = onPull(cell, way);
    }
    drag.current = { x, y, path: way };
  }
  function key(event: KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (done || (!arrow && event.key !== "Backspace")) return;
    event.preventDefault();
    if (!arrow) { if (path.length > 1) onPull(path[path.length - 2], path); return; }
    const head = path[path.length - 1], column = head % size + arrow[0], row = Math.floor(head / size) + arrow[1];
    const cell = cellAt(column, row);
    if (cell >= 0 && (path.indexOf(cell) < 0 || cell === path[path.length - 2])) onPull(cell, path);
  }
  const head = path[path.length - 1], [hx, hy] = at(head, size), before = path.length > 1 ? at(path[path.length - 2], size) : [hx, hy - STEP];
  const line = path.map(cell => at(cell, size).join(" ")).join(" L ");
  return <svg className={`sp-board ${done ? "is-done" : ""}`} viewBox={`0 0 ${size * STEP} ${size * STEP}`} tabIndex={0} role="application" aria-roledescription="Spielfeld"
    aria-label={`Spielfeld mit ${size} mal ${size} Feldern. Pfeiltasten ziehen den Faden, die Rücktaste nimmt ein Feld zurück.`}
    onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={key}>
    {Array.from({ length: size * size }, (_, cell) => { const [x, y] = at(cell, size); return <rect key={cell} className={path.includes(cell) ? "is-laid" : undefined} x={x - 4.6} y={y - 4.6} width={9.2} height={9.2} rx={1.7} />; })}
    <path className="sp-thread" d={`M ${line}${path.length === 1 ? ` L ${hx} ${hy}` : ""}`} />
    {done && <path className="sp-shine" d={`M ${line}`} pathLength={100} />}
    {walls.map(([a, b]) => { const [ax, ay] = at(a, size), [bx, by] = at(b, size), x = (ax + bx) / 2, y = (ay + by) / 2, flat = ax === bx; return <line key={`${a}-${b}`} x1={x - (flat ? 4.2 : 0)} x2={x + (flat ? 4.2 : 0)} y1={y - (flat ? 0 : 4.2)} y2={y + (flat ? 0 : 4.2)} />; })}
    {stops.map((cell, index) => { const [x, y] = at(cell, size); return index === stops.length - 1
      ? <g key={cell} className="sp-goal" transform={`translate(${x} ${y})`}><path d="M -3.1 -3.8 H 3.1 V 3.8 L 1.55 2.7 L 0 3.8 L -1.55 2.7 L -3.1 3.8 Z" /><text y={1.3}>{index + 1}</text></g>
      : <g key={cell} className="sp-stop" transform={`translate(${x} ${y})`}><circle r={3.1} /><text y={1.45}>{index + 1}</text></g>; })}
    {!done && <g className={`sp-ball ${path.length === 1 ? "is-waiting" : ""}`} style={{ transform: `translate(${hx}px, ${hy}px)` }}>
      <circle r={3.7} /><circle className="sp-eye" cx={Math.sign(hx - before[0]) * 1.1} cy={Math.sign(hy - before[1]) * 1.1} r={1.75} /><circle className="sp-pupil" cx={Math.sign(hx - before[0]) * 1.6} cy={Math.sign(hy - before[1]) * 1.6} r={.85} /></g>}
  </svg>;
}

/** The play bill: every solved day is a knot in the month's thread. */
function PlayBill({ today, days }: { today: number; days: Days }) {
  const date = puzzleDate(today), month = date.getUTCMonth(), length = new Date(Date.UTC(date.getUTCFullYear(), month + 1, 0)).getUTCDate();
  const first = today - date.getUTCDate() + 1;
  const played = Object.keys(days).filter(key => Number(key) >= first && Number(key) < first + length).length;
  const bill = playBill(played, EXAMPLE_PLAN.price, EXAMPLE_PLAN.reward);
  const name = date.toLocaleDateString("de-CH", { month: "long", timeZone: "UTC" });
  return <section className="sp-bill" aria-label={`Deine Spielrechnung im ${name}`}>
    <h2>Deine Spielrechnung im {name}</h2>
    <ol aria-hidden="true">{Array.from({ length }, (_, index) => <li key={index} className={`${days[first + index] ? "is-played" : ""} ${first + index === today ? "is-today" : ""}`}>{index + 1}</li>)}</ol>
    <dl><div><dt>Beispielabo</dt><dd>{EXAMPLE_PLAN.price}.00</dd></div><div><dt>{played} {played === 1 ? "gelöstes Rätsel" : "gelöste Rätsel"}</dt><dd>{played ? "−" : ""}{played * EXAMPLE_PLAN.reward}.00</dd></div><div className="sp-total"><dt>CHF</dt><dd key={bill}>{bill}.00</dd></div></dl>
    <p>Nur ein Spiel, kein echtes Guthaben. Ein verpasster Tag kostet nichts, am 1. beginnt eine neue Rechnung.</p>
  </section>;
}

/** Thirty daily entries for the visitor's own calendar, so nobody has to give an address to be reminded. */
function saveReminder() {
  const now = new Date(), two = (value: number) => String(value).padStart(2, "0");
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const start = `${tomorrow.getFullYear()}${two(tomorrow.getMonth() + 1)}${two(tomorrow.getDate())}T180000`;
  const url = `${window.location.origin}/spiel`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Gymora//Spiel//DE", "BEGIN:VEVENT", `UID:faden-${start}@gymora.ch`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART:${start}`, "DURATION:PT5M", "RRULE:FREQ=DAILY;COUNT=30", "TRANSP:TRANSPARENT", "SUMMARY:Der grüne Faden: neues Rätsel", `DESCRIPTION:${url}`, `URL:${url}`, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Der grüne Faden", "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""];
  downloadBlob(new Blob([lines.join("\r\n")], { type: "text/calendar" }), "gymora-raetsel.ics");
}

/** The waiting list right under the result. Asked once: whoever signed up on this device is left in peace. */
function Join({ from }: { from: string }) {
  const [joined] = useState(hasJoined);
  const [code, setCode] = useState("");
  const counted = useRef(false), source = gameSource(from);
  if (joined) return <p className="sp-joined">Du hast dich für die Warteliste eingetragen. Noch nicht bestätigt? Der Link steht in deiner E-Mail. <Link href={`/warteliste?von=${source}`}>Neu eintragen</Link></p>;
  return <section className="sp-real" onFocusCapture={() => { if (!counted.current) { counted.current = true; countVisit(source); } }}>
    <h3>Und das Ganze in echt?</h3><p>Gymora wird ein Fitness-Abo für mehrere Studios in Zürich, bei dem jedes gültige Training deine Rechnung senkt. <b>Noch ist kein Studio dabei.</b> Welches wünschst du dir?</p>
    <WaitlistFields source={source} code={code} onCode={setCode} /></section>;
}

function Result({ number, days, from, beat }: { number: number; days: Days; from: string; beat: number }) {
  const [seconds, hints] = days[number];
  const [note, setNote] = useState("");
  const tomorrow = puzzleSize(number + 1);
  const best = Object.entries(days).every(([key, [time]]) => Number(key) === number || puzzleSize(Number(key)) !== puzzleSize(number) || time > seconds) && Object.keys(days).length > 1;
  function remind() {
    if (!inApp()) { saveReminder(); setNote("Kalenderdatei gespeichert: 30 Tage lang, täglich um 18 Uhr."); return; }
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#stand=${packDays(days)}`);
    setNote("In dieser App geht das nicht. Öffne die Seite über das Menü (drei Punkte) in deinem Browser und tippe dort noch einmal auf «Täglich erinnern».");
  }
  async function share() {
    const url = `${window.location.origin}/spiel?von=empfehlung&nr=${number}&zeit=${seconds}`;
    const text = `Der grüne Faden Nr. ${number}: in ${clock(seconds)} gelöst${hints ? ` (${hints} ${hints === 1 ? "Tipp" : "Tipps"})` : ""}. Bist du schneller?`;
    if (navigator.share) { try { await navigator.share({ title: "Der grüne Faden", text, url }); } catch { /* closed again */ } return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); setNote("Kopiert. Füge es in eine Nachricht ein."); } catch { window.prompt("Link kopieren:", url); }
  }
  return <section className="sp-result">
    <h2><Check size={24} strokeWidth={3} aria-hidden="true" /> Gelöst in {clock(seconds)}</h2>
    {beat > 0 && <p className="sp-duel">{duel(seconds, beat)}</p>}
    <p>{best && "Deine Bestzeit für diese Grösse. "}{hints > 0 && `Mit ${hints} ${hints === 1 ? "Tipp" : "Tipps"}. `}Morgen wartet Nr. {number + 1} mit {tomorrow} × {tomorrow} Feldern.</p>
    <div className="sp-actions"><button type="button" onClick={() => void share()}><Share2 size={18} aria-hidden="true" /> Herausfordern</button>
      <button type="button" onClick={remind}><CalendarPlus size={18} aria-hidden="true" /> Täglich erinnern</button></div>
    <p className="sp-note" role="status">{note}</p>
    <Join from={from} />
  </section>;
}

/** One puzzle a day. Everything happens on the visitor's device; the server only sends the page. */
export function FadenGame() {
  const [rules, setRules] = useState<Rules | null>(null);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [message, setMessage] = useState("");
  const [visit, setVisit] = useState({ from: "direkt", beat: 0 });
  const puzzle = useMemo(() => game && rules && rules.puzzleOf(game.number), [game?.number, rules]); // eslint-disable-line react-hooks/exhaustive-deps -- the puzzle depends on the day alone
  const done = Boolean(game && saved?.days[game.number]);

  useEffect(() => { fetch(RULES).then(response => response.ok ? response.arrayBuffer() : Promise.reject()).then(loadRules).then(setRules).catch(() => setFailed(true)); }, []);
  const openToday = useCallback(() => {
    if (!rules) return;
    const number = puzzleNumber(new Date());
    takeAlong(number);
    const stored = readSaved(), today = rules.puzzleOf(number);
    setSaved(stored); setMessage("");
    setGame(stored.days[number] ? { number, path: today.solution, seconds: stored.days[number][0], hints: stored.days[number][1] } : stored.open?.number === number ? stored.open : { number, path: [today.stops[0]], seconds: 0, hints: 0 });
  }, [rules]);
  useEffect(() => {
    openToday();
    const query = new URLSearchParams(window.location.search), beat = Number(query.get("zeit")), number = Number(query.get("nr")), today = puzzleNumber(new Date());
    setVisit({ from: waitlistSource(query.get("von")), beat: number === today && Number.isInteger(beat) && beat > 0 && beat < 3600 ? beat : 0 });
    if (number > 0 && number < today) setMessage(`Die Herausforderung galt für Nr. ${number}. Heute gibt es ein neues Rätsel.`);
  }, [openToday]);
  // A page left open overnight shows the new puzzle when somebody comes back to it.
  useEffect(() => {
    const back = () => { if (!document.hidden && game && game.number !== puzzleNumber(new Date())) openToday(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [game, openToday]);
  const running = Boolean(game && !done && (game.path.length > 1 || game.seconds > 0));
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => { if (!document.hidden) setGame(old => old && { ...old, seconds: old.seconds + 1 }); }, 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => { if (running && game && saved) writeSaved({ ...saved, open: game }); }, [running, game, saved]);

  if (!game || !puzzle || !saved || !rules) return <div className="sp-game"><Intro /><div className="sp-play"><div className="sp-bar" />{failed ? <div role="alert"><p className="sp-message">Das Rätsel konnte nicht geladen werden.</p><div className="sp-actions"><button type="button" onClick={() => window.location.reload()}><RotateCcw size={18} aria-hidden="true" /> Neu laden</button></div></div> : <div className="sp-board" />}</div></div>;

  function lay(path: number[], hints = game!.hints) {
    setGame(old => old && { ...old, path, hints });
    if (!isDone(puzzle!, path)) return;
    const next: Saved = { days: { ...saved!.days, [game!.number]: [Math.max(1, game!.seconds), hints] } };
    writeSaved(next); setSaved(next); setMessage(`Gelöst in ${clock(Math.max(1, game!.seconds))}.`);
    if (!calm()) navigator.vibrate?.([12, 60, 24]);
  }
  function onPull(target: number, from: number[]) {
    const { path, stopped } = rules!.pull(puzzle!, from, target);
    const due = puzzle!.stops.filter(cell => path.includes(cell)).length + 1, left = puzzle!.size ** 2 - path.length - 1;
    setMessage(stopped === "order" ? `Zuerst kommt die ${due}.` : stopped === "early" ? `Vor der Rechnung ${left === 1 ? "ist noch 1 Feld" : `sind noch ${left} Felder`} frei.` : stopped === "wall" ? "Da steht eine Wand." : "");
    if (path.length !== from.length) { lay(path); if (path.length > from.length && puzzle!.stops.includes(path[path.length - 1]) && !calm()) navigator.vibrate?.(8); }
    return path;
  }
  return <div className="sp-game"><Intro />
    <div className="sp-play">
      <div className="sp-bar"><b>Nr. {game.number}</b>{visit.beat > 0 && !done && <span>Zu schlagen: {clock(visit.beat)}</span>}<time aria-label="Zeit">{clock(game.seconds)}</time></div>
      <Board puzzle={puzzle} path={game.path} done={done} onPull={onPull} />
      <p className={done ? "sp-hidden" : "sp-message"} role="status">{message}</p>
      {done ? <Result number={game.number} days={saved.days} from={visit.from} beat={visit.beat} /> : <div className="sp-actions">
        <button type="button" onClick={() => { lay(rules.hint(puzzle, game.path), game.hints + 1); setMessage("Drei Felder gelegt."); }}><Lightbulb size={18} aria-hidden="true" /> Tipp</button>
        <button type="button" disabled={game.path.length < 2} onClick={() => { lay([puzzle.stops[0]]); setMessage(""); }}><RotateCcw size={18} aria-hidden="true" /> Von vorn</button></div>}
    </div>
    <PlayBill today={game.number} days={saved.days} />
  </div>;
}

const Intro = () => <div className="sp-intro"><h1>Der grüne Faden</h1><p>Zieh die Kugel der Reihe nach über alle Nummern bis zur Rechnung. Jedes Feld genau einmal.</p></div>;
