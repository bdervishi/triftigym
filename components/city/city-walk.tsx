"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Bike, Footprints, Gauge, Play, X } from "lucide-react";
import { CityChase, type ChaseParts } from "@/components/city/city-chase";
import { CityList } from "@/components/city/city-list";
import { MIN_WISHES, PLACES, QUARTER } from "@/lib/city/places";
import { citySource, waitlistSource } from "@/lib/domain/origin";
import { hasJoined } from "@/lib/joined";
import { calm } from "@/lib/motion";
import type { Report, Status, StreetWalk } from "@/lib/city/walk";

type Phase = "ready" | "loading" | "walking" | "arrived" | "playing" | "failed";
const KEYS: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const REACH = 56;
const asText = (r: Report) => `Gymora-Stadt: ${r.average} Bilder pro Sekunde, langsame Stellen ${r.slow}, Stufe ${r.quality}, Bild ${r.size}, Grafik ${r.graphics}`;

/** The first room of the sample studio, for behind its window. Without it the window just shines. */
async function loadRoom(url: string, signal: AbortSignal) { try { const answer = await fetch(url, { signal }); return answer.ok ? await createImageBitmap(await answer.blob(), { imageOrientation: "flipY" }) : null; } catch (error) { if (signal.aborted) throw error; return null; } }

/** One street to walk through. Everything is loaded and calculated only after the tap on the start button. */
export function CityWalk({ files = "/stadt/", site = "", wishes = null, measure = false }: { files?: string; /** Address of the website, when the walk stands somewhere else. */ site?: string; wishes?: number | null; /** Shows how many pictures a second the device manages. */ measure?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), walk = useRef<StreetWalk | null>(null), cancel = useRef<AbortController | null>(null), pointers = useRef(new Map<number, { stick: boolean; x: number; y: number }>()), knob = useRef<HTMLSpanElement>(null), pad = useRef<HTMLSpanElement>(null), go = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<Phase>("ready"), [share, setShare] = useState(0), [status, setStatus] = useState<Status | null>(null), [open, setOpen] = useState(false), [hint, setHint] = useState(true), [copied, setCopied] = useState(false), [touch, setTouch] = useState(false), [from, setFrom] = useState({ source: "stadt", studio: "", measure }), [joined, setJoined] = useState(false), [parts, setParts] = useState<ChaseParts | null>(null), [play, setPlay] = useState(true), audio = useRef<AudioContext | null>(null);
  // Read after the first drawing, so the page can be kept ready for everybody.
  useEffect(() => { const q = new URLSearchParams(window.location.search); setFrom({ source: citySource(waitlistSource(q.get("von"))), studio: PLACES.find(p => p.id === q.get("ab"))?.id ?? "", measure: measure || q.has("messen") }); }, [measure]);
  const target = site ? "_blank" : undefined, to = (path: string) => `${site}${path}${["/agb", "/privacy", "/impressum"].includes(path) ? "" : `?von=${from.source}${path === "/warteliste" ? `&plz=${QUARTER.code}` : ""}`}`;

  /** `game`: the chase, otherwise a walk. */
  const start = async (game: boolean) => {
    setPlay(game); if (game && !audio.current) try { audio.current = new AudioContext(); } catch { /* the chase works without sound */ }
    const fingers = window.matchMedia("(pointer: coarse)").matches; setTouch(fingers); setPhase("loading"); setShare(0); cancel.current = new AbortController();
    try {
      const { signal } = cancel.current, [{ StreetWalk }, { loadStreet }, chase, noises] = await Promise.all([import("@/lib/city/walk"), import("@/lib/city/pack"), game ? import("@/lib/city/chase/chase") : null, game ? import("@/lib/city/chase/sound").catch(() => null) : null]), [street, room] = await Promise.all([loadStreet(`${files}strasse-2.bin`, part => setShare(part * .8), signal), loadRoom(`${files}studio.webp`, signal)]);
      if (!canvas.current || cancel.current.signal.aborted) return;
      setShare(.86); await new Promise(done => setTimeout(done, 60)); // let the bar appear before the device draws the facades
      const scene = new StreetWalk(canvas.current, street, { calm: calm(), touch: fingers, room, wishes, from: from.studio, onStatus: setStatus, onArrive: () => { setJoined(hasJoined()); setPhase("arrived"); setHint(false); }, onLost: () => setPhase("failed") }); walk.current = scene;
      setShare(.95); await scene.warm(); if (cancel.current.signal.aborted) return; scene.start(); if (chase) { const ctx = audio.current; setJoined(hasJoined()); setParts({ Game: chase.Chase, ctx, sound: ctx && noises ? new noises.Sound(ctx) : null }); setPhase("playing"); } else setPhase("walking");
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) { console.error(error); walk.current?.dispose(); walk.current = null; setPhase("failed"); } }
  };
  useEffect(() => () => { cancel.current?.abort(); walk.current?.dispose(); walk.current = null; void audio.current?.close(); audio.current = null; }, []);

  const moving = phase === "walking" || phase === "arrived";
  useEffect(() => {
    if (!moving) return; const held = new Set<string>();
    const steer = () => { let x = 0, y = 0; for (const k of held) if (KEYS[k]) { x += KEYS[k][0]; y += KEYS[k][1]; } const l = Math.hypot(x, y) || 1, push = held.has("ShiftLeft") || held.has("ShiftRight") ? 1 : .88; walk.current?.steer(x / l * push, y / l * push); };
    const down = (e: KeyboardEvent) => { if (e.code === "KeyE" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { walk.current?.mount(); return; } if (e.metaKey || e.ctrlKey || e.altKey || !(e.code in KEYS || e.code.startsWith("Shift"))) return; if (e.code in KEYS) { e.preventDefault(); setHint(false); } held.add(e.code); steer(); };
    const up = (e: KeyboardEvent) => { if (held.delete(e.code)) steer(); }, still = () => { held.clear(); walk.current?.steer(0, 0); };
    const seen = () => { still(); if (document.hidden) walk.current?.stop(); else walk.current?.start(); }, size = new ResizeObserver(() => walk.current?.resize());
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", still); document.addEventListener("visibilitychange", seen); if (canvas.current) size.observe(canvas.current); go.current?.focus({ preventScroll: true });
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", still); document.removeEventListener("visibilitychange", seen); size.disconnect(); };
  }, [moving]);

  /** Left thumb walks, the other finger or the mouse looks around. */
  const press = (e: React.PointerEvent) => {
    if (!moving) return; e.currentTarget.setPointerCapture(e.pointerId); const stick = e.pointerType !== "mouse" && e.clientX < window.innerWidth * .5 && ![...pointers.current.values()].some(p => p.stick); pointers.current.set(e.pointerId, { stick, x: e.clientX, y: e.clientY });
    if (stick && pad.current) { const box = e.currentTarget.getBoundingClientRect(); pad.current.style.left = `${e.clientX - box.left}px`; pad.current.style.top = `${e.clientY - box.top}px`; pad.current.dataset.on = "true"; setHint(false); }
  };
  const drag = (e: React.PointerEvent) => {
    const p = pointers.current.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (p.stick) { const l = Math.hypot(dx, dy), k = Math.min(1, REACH / (l || 1)); if (knob.current) knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`; walk.current?.steer(dx * k / REACH, -dy * k / REACH); }
    else { const f = e.pointerType === "mouse" ? .0042 : .0062; walk.current?.look(dx * f, dy * f * .8); p.x = e.clientX; p.y = e.clientY; }
  };
  const release = (e: React.PointerEvent) => { const p = pointers.current.get(e.pointerId); pointers.current.delete(e.pointerId); if (p?.stick) { walk.current?.steer(0, 0); if (pad.current) delete pad.current.dataset.on; if (knob.current) knob.current.style.transform = ""; } };
  const lead = () => { const on = !status?.follow; walk.current?.lead(on); setStatus(s => s && { ...s, follow: on }); setHint(false); };
  const mount = () => { walk.current?.mount(); setStatus(s => s && { ...s, bike: s.bike === "on" ? "near" : "on" }); go.current?.focus({ preventScroll: true }); };
  const copy = useCallback(async (r: Report) => { try { await navigator.clipboard.writeText(asText(r)); setCopied(true); setTimeout(() => setCopied(false), 2400); } catch { setOpen(true); } }, []);
  const report = status?.report ?? null, studio = PLACES.find(p => p.id === status?.studio);
  /** Whoever comes back from the tour goes on in front of the door. */
  const enter = (id: string) => { if (site) return; const url = new URL(window.location.href); url.searchParams.set("ab", id); window.history.replaceState(window.history.state, "", url); };

  return <><div className="st-stage" data-phase={phase}>
    <canvas ref={canvas} aria-label="Strasse in Zürich in der Abendsonne. Eine Person mit grünem Kapuzenpullover folgt einem grünen Faden, zu Fuss oder auf einem grünen Velo. Autos fahren vorbei, auf den Trottoirs gehen Leute. Am Weg liegt ein erfundenes Beispielstudio mit leuchtendem Schild." onPointerDown={press} onPointerMove={drag} onPointerUp={release} onPointerCancel={release} />
    <span ref={pad} className="st-pad" aria-hidden="true"><span ref={knob} /></span>
    {(phase === "ready" || phase === "loading" || phase === "failed") && <div className="st-cover" style={{ backgroundImage: `linear-gradient(180deg, rgb(20 27 23 / 0) 38%, rgb(20 27 23 / .82)), url(${files}start.jpg)` }}><div>
      <h1>Lauf durch Zürich</h1>
      {phase === "failed" ? <><p role="alert">Dein Gerät konnte die Strasse nicht zeichnen. Versuch es nochmals oder nimm einen aktuellen Browser.</p><button className="button button-lime" onClick={() => void start(play)}>Nochmals versuchen</button></>
        : phase === "loading" ? <><p role="status">{share < .8 ? "Die Strasse wird geladen." : "Dein Gerät baut die Häuser auf."}</p><progress max={1} value={share} aria-label="Fortschritt" /></>
          : <><p>Eine echte Strasse im Kreis 4, bis zum Helvetiaplatz. Jag dem grünen Faden nach oder schau dich in Ruhe um.</p><div className="st-begin">{from.studio ? <button className="button button-lime" onClick={() => void start(false)}>Weiterlaufen</button> : <><button className="button button-lime" onClick={() => void start(true)}>Fadenjagd spielen</button><button className="button st-calm" onClick={() => void start(false)}>Nur spazieren</button></>}</div><small>Lädt etwa 2 MB</small></>}
    </div></div>}
    {moving && <>
      {from.measure && <button className="st-pace" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="st-values"><Gauge size={17} aria-hidden="true" />{report ? `${report.average} Bilder/s` : "misst …"}</button>}
      {open && <section className="st-values" id="st-values" aria-label="Messwerte"><button className="st-close" onClick={() => setOpen(false)} aria-label="Messwerte schliessen"><X size={18} aria-hidden="true" /></button><Values report={report} />{report && <button className="button" onClick={() => copy(report)}>{copied ? "Kopiert" : "Werte kopieren"}</button>}</section>}
      {phase === "walking" && studio && <section className="st-studio" aria-label={studio.name} aria-live="polite"><h2>{studio.name} <small>{studio.tag}</small></h2><p>{studio.text}</p><a className="button button-lime" href={to(studio.door)} target={target} onClick={() => enter(studio.id)}>{studio.action} <ArrowRight size={18} aria-hidden="true" /></a></section>}
      {phase === "walking" && <div className="st-bar">{status?.edge ? <p role="status">Hier geht es nicht weiter. Dreh dich um.</p> : hint ? <p>{touch ? "Linker Daumen läuft, rechter schaut sich um." : "Pfeiltasten laufen, Umschalttaste rennt, Maus schaut sich um. E steigt aufs Velo."}</p> : status && <p>Noch {status.left} m{status.bike === "on" && `, ${Math.round(status.speed * 3.6)} km/h`}</p>}{hint && parts && <button className="button st-bike" onClick={() => setPhase("playing")}><Play size={18} aria-hidden="true" />Fadenjagd spielen</button>}{status?.bike && <button className="button st-bike" onClick={mount}><Bike size={19} aria-hidden="true" />{status.bike === "on" ? "Absteigen" : "Aufs Velo"}</button>}<button ref={go} className="button button-lime" onClick={lead} aria-pressed={!!status?.follow}><Footprints size={18} aria-hidden="true" />{!status?.follow ? "Dem Faden folgen" : status.bike === "on" ? "Selber lenken" : "Selber laufen"}</button></div>}
      {phase === "arrived" && <section className="st-end" aria-labelledby="st-end-title"><h2 id="st-end-title">{joined ? "Angekommen am Helvetiaplatz" : "Welches Studio fehlt hier?"}</h2>
        {joined ? <p>Du hast dich schon für die Warteliste eingetragen. Der Link zum Bestätigen steht in deiner E-Mail.</p> : <p><b>Noch ist kein Studio dabei.</b> {wishes !== null && wishes >= MIN_WISHES ? `${wishes} Leute wünschen sich im ${QUARTER.name} schon eines.` : "Deine Stimme entscheidet mit, wo wir zuerst anfragen."}</p>}
        <div><a className="button button-lime" href={to(joined ? "/spiel" : "/warteliste")} target={target}>{joined ? "Rätsel des Tages spielen" : "Wunschstudio nennen"} <ArrowRight size={18} aria-hidden="true" /></a><button className="button" onClick={() => { walk.current?.again(); setPhase("walking"); }}>Nochmals laufen</button>{parts && <button className="button" onClick={() => setPhase("playing")}>Fadenjagd spielen</button>}</div></section>}
    </>}
    {phase === "playing" && parts && walk.current && <CityChase walk={walk.current} parts={parts} touch={touch} calm={calm()} joined={joined} to={to} target={target} onQuit={() => { setPhase("walking"); setHint(true); }} />}
    <footer className="st-foot"><a href={`${site}/?von=${from.source}`} target={target}>Gymora</a><span>Häuser echt, Fassaden erfunden. Geodaten © <a href="https://www.swisstopo.admin.ch" target="_blank" rel="noreferrer">swisstopo</a></span></footer>
  </div>{!moving && phase !== "loading" && phase !== "playing" && <CityList to={to} wishes={wishes} target={target} />}</>;
}
function Values({ report }: { report: Report | null }) {
  if (!report) return <p>Nach ein paar Sekunden stehen hier die Messwerte.</p>;
  return <dl><div><dt>Bilder pro Sekunde</dt><dd>{report.average}</dd></div><div><dt>Langsame Stellen</dt><dd>{report.slow}</dd></div><div><dt>Qualität</dt><dd>{report.quality}</dd></div><div><dt>Bildgrösse</dt><dd>{report.size}</dd></div><div><dt>Grafik</dt><dd>{report.graphics}</dd></div></dl>;
}
