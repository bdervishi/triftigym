"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Footprints, Pause, Play, RotateCcw, Share2, Star, Volume2, VolumeX } from "lucide-react";
import { GIFTS, LEGS, THREAD, type Gift } from "@/lib/city/chase/balance";
import { seedOfDay, type Happening, type Round } from "@/lib/city/chase/round";
import type { Chase } from "@/lib/city/chase/chase";
import type { Sound } from "@/lib/city/chase/sound";
import type { StreetWalk } from "@/lib/city/walk";

export type ChaseParts = { Game: typeof Chase; sound: Sound | null; ctx: AudioContext | null };
type View = "intro" | "ride" | "choose" | "pause" | "won" | "lost";
type End = { points: number; stars: number; leg: number; lights: number; hits: number; best: number; record: boolean };
const KEY = "gymora:fadenjagd", MUTE = "gymora:fadenjagd-ton", STEER = 46, number = new Intl.NumberFormat("de-CH");
type Saved = { best: number; stars: number };
const read = (): Saved => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? "") as Saved; if (typeof s.best === "number") return s; } catch { /* first round */ } return { best: 0, stars: 0 }; };
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* not allowed */ } };
const muted = () => { try { return localStorage.getItem(MUTE) === "aus"; } catch { return false; } };
const WORDS: Record<string, string> = { gate: "Absperrung!", door: "Autotür!", walker: "Vortritt für Fussgänger!", ball: "Ball getroffen!", car: "Auto berührt!" };

/** The chase over the street: what one sees of the score, and everything between the legs. The street itself is drawn by StreetWalk. */
export function CityChase({ walk, parts, touch, calm, joined, to, target, onQuit }: { walk: StreetWalk; parts: ChaseParts; touch: boolean; calm: boolean; joined: boolean; to: (path: string) => string; target?: string; onQuit: () => void }) {
  const [view, setView] = useState<View>("intro"), [offer, setOffer] = useState<Gift[]>([]), [leg, setLeg] = useState(0), [end, setEnd] = useState<End | null>(null), [off, setOff] = useState(muted), [note, setNote] = useState(""), [hint, setHint] = useState("");
  const chase = useRef<Chase | null>(null), now = useRef<View>("intro"), box = useRef<HTMLDivElement>(null), points = useRef<HTMLSpanElement>(null), factor = useRef<HTMLSpanElement>(null), pops = useRef<HTMLDivElement>(null), first = useRef<HTMLButtonElement>(null), shown = useRef({ points: -1, thread: -1, factor: 0 }), taught = useRef({ hop: false });
  const held = useRef(new Set<string>()), finger = useRef<{ id: number; x: number; y: number; at: number; far: boolean; up: boolean } | null>(null), knob = useRef<HTMLSpanElement>(null), pad = useRef<HTMLSpanElement>(null);
  const go = useCallback((next: View) => { now.current = next; setView(next); }, []);

  /** A word that flies up over the rider. */
  const pop = useCallback((text: string, kind: "good" | "bad" | "plain" = "good") => { const p = pops.current; if (!p) return; while (p.childElementCount > 3) p.firstElementChild!.remove(); const e = document.createElement("span"); e.textContent = text; e.dataset.kind = kind; e.addEventListener("animationend", () => e.remove()); p.append(e); }, []);
  const begin = useCallback(() => {
    shown.current = { points: -1, thread: -1, factor: 0 }; held.current.clear(); finger.current = null; setLeg(0); setEnd(null); setNote("");
    const step = (round: Round, happened: readonly Happening[]) => {
      const s = shown.current, share = Math.round(round.thread / THREAD.full * 500) / 500; if (s.points !== round.points) { s.points = round.points; if (points.current) points.current.textContent = number.format(round.points); }
      if (s.thread !== share && box.current) { s.thread = share; box.current.style.setProperty("--thread", String(Math.min(1, share / (round.full / THREAD.full)))); box.current.dataset.low = String(round.thread < THREAD.low); } if (s.factor !== round.factor && factor.current) { s.factor = round.factor; factor.current.textContent = `×${round.factor}`; factor.current.dataset.on = String(round.factor > 1); if (round.factor > 1 && !calm) factor.current.animate([{ transform: "scale(1.7)" }, { transform: "scale(1)" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" }); }
      for (const e of happened) {
        if (e.type === "near") pop(`Knapp! +${e.points}`); if (e.type === "jump") { pop(`Sprung! +${e.points}`); taught.current.hop = true; setHint(""); } if (e.type === "carton") pop(`+${e.points}`, "plain"); if (e.type === "chain") pop(`Serie zu Ende: ${e.lost} Lichter`, "plain");
        if (e.type === "hit") { pop(e.saved ? "Der Helm hält!" : WORDS[e.by], e.saved ? "good" : "bad"); if (!e.saved && box.current && !calm) { box.current.dataset.hit = "false"; void box.current.offsetWidth; box.current.dataset.hit = "true"; } } if (e.type === "goal" && e.clean) pop("Ohne Stoss! +250"); if (e.type === "leg") setLeg(e.number);
        if (e.type === "choose") { setOffer([...round.offer]); go("choose"); }
        if (e.type === "won" || e.type === "lost") { const old = read(), record = round.points > old.best; if (record) keep(KEY, JSON.stringify({ best: round.points, stars: Math.max(old.stars, round.stars) })); setEnd({ points: round.points, stars: round.stars, leg: round.leg, lights: round.taken, hits: round.hits, best: Math.max(old.best, round.points), record: record && old.best > 0 }); setTimeout(() => go(e.type), e.type === "won" ? 1500 : 900); }
      }
      if (round.leg === 0 && round.phase === "ride" && !taught.current.hop && round.hazards.some(h => h.kind === "gate" && h.u > round.u && h.u - round.u < 16)) setHint(touch ? "Kurz tippen: hüpfen" : "Leertaste: hüpfen");
    };
    chase.current = walk.play(parts.Game, { seed: seedOfDay(new Date()), sound: parts.sound, onStep: step });
  }, [walk, parts, calm, touch, go, pop]);
  useEffect(() => { begin(); chase.current!.hold = true; parts.sound?.quiet(muted()); return () => { walk.quit(); parts.sound?.quiet(true); void parts.ctx?.suspend(); }; }, [begin, parts, walk]);
  useEffect(() => { if (view !== "ride") first.current?.focus({ preventScroll: true }); }, [view]);

  const ride = () => { void parts.ctx?.resume(); if (chase.current) chase.current.hold = false; walk.start(); go("ride"); };
  const pause = useCallback(() => { if (now.current !== "ride") return; walk.stop(); void parts.ctx?.suspend(); go("pause"); }, [walk, parts, go]);
  const again = () => { begin(); ride(); };
  const choose = useCallback((gift: Gift) => { chase.current?.choose(gift); setOffer([]); go("ride"); }, [go]);
  const sound = useCallback(() => setOff(was => { keep(MUTE, was ? "an" : "aus"); parts.sound?.quiet(!was); return !was; }), [parts]);

  useEffect(() => {
    const steer = () => { const h = held.current, x = (h.has("ArrowRight") || h.has("KeyD") ? 1 : 0) - (h.has("ArrowLeft") || h.has("KeyA") ? 1 : 0); walk.steer(x, h.has("ArrowDown") || h.has("KeyS") ? -1 : 0); };
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === "KeyM" && !e.repeat) return sound(); if (now.current === "choose" && !e.repeat && (e.code === "Digit1" || e.code === "Digit2")) { const gift = chase.current?.round.offer[e.code === "Digit1" ? 0 : 1]; if (gift) choose(gift); return; }
      if (now.current !== "ride") return; if (["Escape", "KeyP"].includes(e.code)) { pause(); return; } if (["Space", "ArrowUp", "KeyW"].includes(e.code)) { e.preventDefault(); if (!e.repeat && chase.current) chase.current.input.hop = true; return; } if (["ArrowLeft", "ArrowRight", "ArrowDown", "KeyA", "KeyD", "KeyS"].includes(e.code)) { e.preventDefault(); held.current.add(e.code); steer(); }
    };
    const up = (e: KeyboardEvent) => { if (held.current.delete(e.code)) steer(); }, away = () => { held.current.clear(); walk.steer(0, 0); pause(); }, hidden = () => { if (document.hidden) { away(); walk.stop(); } else if (now.current !== "pause") walk.start(); }, size = new ResizeObserver(() => walk.resize());
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", away); document.addEventListener("visibilitychange", hidden); if (box.current) size.observe(box.current);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", away); document.removeEventListener("visibilitychange", hidden); size.disconnect(); };
  }, [walk, pause, choose, sound]);

  /** One thumb does it all: pushing to the side steers, a short tap or a second finger hops, pulling down brakes. */
  const press = (e: React.PointerEvent) => { if (now.current !== "ride" || !chase.current) return; e.currentTarget.setPointerCapture(e.pointerId); if (finger.current) { chase.current.input.hop = true; return; } finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, far: false, up: false }; if (pad.current) { const r = e.currentTarget.getBoundingClientRect(); pad.current.style.left = `${e.clientX - r.left}px`; pad.current.style.top = `${e.clientY - r.top}px`; } };
  const drag = (e: React.PointerEvent) => {
    const f = finger.current; if (!f || f.id !== e.pointerId || now.current !== "ride") return; const dx = e.clientX - f.x, dy = e.clientY - f.y; if (Math.hypot(dx, dy) > 12 && !f.far) { f.far = true; if (pad.current) pad.current.dataset.on = "true"; } if (!f.far) return;
    if (dy < -44 && !f.up) { f.up = true; if (chase.current) chase.current.input.hop = true; } if (dy > -14) f.up = false; if (Math.abs(dx) > STEER) f.x += dx - Math.sign(dx) * STEER; const x = Math.max(-1, Math.min(1, dx / STEER)); walk.steer(x, dy > 62 ? -1 : 0); if (knob.current) knob.current.style.transform = `translate(${x * STEER}px, ${dy > 62 ? 30 : 0}px)`;
  };
  const release = (e: React.PointerEvent) => { const f = finger.current; if (!f || f.id !== e.pointerId) return; finger.current = null; if (!f.far && e.type === "pointerup" && e.timeStamp - f.at < 260 && chase.current) chase.current.input.hop = true; walk.steer(0, 0); if (pad.current) delete pad.current.dataset.on; if (knob.current) knob.current.style.transform = ""; };

  async function share() {
    if (!end) return; const text = `Fadenjagd vom ${new Date().toLocaleDateString("de-CH", { day: "numeric", month: "long" })}: ${number.format(end.points)} Punkte. Schaffst du mehr?`, url = "https://www.gymora.ch/stadt?von=empfehlung";
    if (navigator.share) { try { await navigator.share({ title: "Fadenjagd", text, url }); } catch { /* closed again */ } return; } try { await navigator.clipboard.writeText(`${text} ${url}`); setNote("Kopiert. Füge es in eine Nachricht ein."); } catch { window.prompt("Link kopieren:", url); }
  }
  const over = view === "won" || view === "lost";
  return <div ref={box} className="ch" data-view={view}>
    <div className="ch-field" onPointerDown={press} onPointerMove={drag} onPointerUp={release} onPointerCancel={release} />
    <span ref={pad} className="st-pad" aria-hidden="true"><span ref={knob} /></span>
    <div className="ch-hit" aria-hidden="true" />
    <div className="ch-top"><div className="ch-thread" aria-hidden="true"><i /><b /></div><p className="ch-score"><span ref={points}>0</span> <span ref={factor} className="ch-factor" data-on="false">×1</span></p>
      <div className="ch-tools"><button onClick={sound} aria-pressed={!off} aria-label={off ? "Ton einschalten" : "Ton ausschalten"}>{off ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}</button>{view === "ride" && <button onClick={pause} aria-label="Pause"><Pause size={20} aria-hidden="true" /></button>}</div></div>
    <div ref={pops} className="ch-pops" aria-hidden="true" />
    {view === "ride" && <p key={leg} className="ch-leg"><span>Etappe {leg + 1} von {LEGS.length}</span>{LEGS[leg].name}</p>}
    {view === "ride" && hint && <p className="ch-hint" role="status">{hint}</p>}
    {view === "intro" && <section className="ch-card" aria-labelledby="ch-intro"><h1 id="ch-intro">Fadenjagd</h1><p>Sammle die grünen Lichter, sonst geht dir der Faden aus. {touch ? "Schieb den Daumen nach links oder rechts, um zu lenken. Tippe kurz, um zu hüpfen." : "Lenke mit den Pfeiltasten und hüpfe mit der Leertaste. Die Pfeiltaste nach unten bremst."}</p><div><button ref={first} className="button button-lime" onClick={ride}><Play size={18} aria-hidden="true" />Los</button><button className="button" onClick={onQuit}><Footprints size={18} aria-hidden="true" />Nur spazieren</button></div></section>}
    {view === "choose" && <section className="ch-card ch-gifts" aria-labelledby="ch-choose"><h2 id="ch-choose">Etappe geschafft. Was nimmst du mit?</h2><div>{offer.map((g, i) => <button key={g} ref={i ? undefined : first} onClick={() => choose(g)}><Sign gift={g} /><b>{GIFTS[g].name}</b><span>{GIFTS[g].text}</span></button>)}</div></section>}
    {view === "pause" && <section className="ch-card" aria-labelledby="ch-pause"><h2 id="ch-pause">Pause</h2><p>Etappe {leg + 1} von {LEGS.length}. {touch ? "Schieben lenkt, tippen hüpft, nach unten ziehen bremst." : "Pfeiltasten lenken, Leertaste hüpft, M schaltet den Ton."}</p><div><button ref={first} className="button button-lime" onClick={ride}><Play size={18} aria-hidden="true" />Weiter</button><button className="button" onClick={again}><RotateCcw size={18} aria-hidden="true" />Neu starten</button><button className="button" onClick={() => { void parts.ctx?.resume(); walk.start(); onQuit(); }}><Footprints size={18} aria-hidden="true" />Nur spazieren</button></div></section>}
    {over && end && <section className="ch-card" aria-labelledby="ch-end"><h2 id="ch-end">{view === "won" ? "Angekommen am Helvetiaplatz" : "Der Faden ist gerissen"}</h2>
      {view === "won" && <p className="ch-stars" aria-label={`${end.stars} von 3 Sternen`}>{[0, 1, 2].map(i => <Star key={i} size={34} aria-hidden="true" data-on={i < end.stars} />)}</p>}
      <p className="ch-total"><strong>{number.format(end.points)}</strong> Punkte{end.record ? ", dein neuer Rekord" : end.best > end.points ? `. Dein Rekord: ${number.format(end.best)}` : ""}</p>
      <p>{view === "won" ? `${end.lights} Lichter gesammelt, ${end.hits === 0 ? "kein einziger Stoss" : end.hits === 1 ? "ein Stoss" : `${end.hits} Stösse`}.` : `Du warst in Etappe ${end.leg + 1} von ${LEGS.length}. Jedes Licht macht deinen Faden länger.`} Morgen liegt alles anders.</p>
      <div><button ref={first} className="button button-lime" onClick={again}><RotateCcw size={18} aria-hidden="true" />Nochmals</button>{view === "won" && <button className="button" onClick={() => void share()}><Share2 size={18} aria-hidden="true" />Herausfordern</button>}<button className="button" onClick={onQuit}><Footprints size={18} aria-hidden="true" />Nur spazieren</button></div>{note && <p role="status">{note}</p>}
      <p className="ch-wish">{joined ? "Lust auf ein Rätsel?" : "Welches Studio fehlt in dieser Strasse?"} <a href={to(joined ? "/spiel" : "/warteliste")} target={target}>{joined ? "Rätsel des Tages spielen" : "Wunschstudio nennen"} <ArrowRight size={16} aria-hidden="true" /></a></p></section>}
  </div>;
}
/** One drawing per present, in the thread's own line. */
function Sign({ gift }: { gift: Gift }) {
  const d: Record<Gift, string> = { magnet: "M14 8v20a10 10 0 0 0 20 0V8M14 16h8M26 16h8M22 8v20a2 2 0 0 0 4 0V8M14 8h8M26 8h8", spool: "M12 8h24M12 40h24M16 8v32M32 8v32M16 15l16 4M16 22l16 4M16 29l16 4", springs: "M14 40h20M14 34l20-5M34 29l-20-5M14 24l20-5M34 19l-20-5M12 8h24", helmet: "M8 30a16 16 0 0 1 32 0zM8 30h34M20 15l-3 15M28 15l3 15M14 30l6 10", thrift: "M24 42c-9 0-15-6-15-14C9 16 22 14 38 7c1 20-4 35-14 35zM10 42c4-10 11-17 19-22" };
  return <svg viewBox="0 0 48 48" aria-hidden="true"><path d={d[gift]} /></svg>;
}
