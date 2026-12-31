"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bike, Footprints, Gauge, X } from "lucide-react";
import { calm } from "@/lib/motion";
import type { Report, Status, StreetWalk } from "@/lib/city/walk";

type Phase = "ready" | "loading" | "walking" | "arrived" | "failed";
const KEYS: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const REACH = 56;
const verdict = (r: Report) => r.average >= 50 ? "Das läuft sehr flüssig." : r.average >= 30 ? "Das läuft gut." : "Das ruckelt. Genau das wollen wir wissen.";
const asText = (r: Report) => `Gymora-Stadt, Probestück: ${r.average} Bilder pro Sekunde, langsame Stellen ${r.slow}, Stufe ${r.quality}, Bild ${r.size}, Grafik ${r.graphics}`;

/** One street to walk through. Everything is loaded and calculated only after the tap on the start button. */
export function CityWalk({ files = "/stadt/", home = "/" }: { files?: string; home?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), walk = useRef<StreetWalk | null>(null), cancel = useRef<AbortController | null>(null), pointers = useRef(new Map<number, { stick: boolean; x: number; y: number }>()), knob = useRef<HTMLSpanElement>(null), pad = useRef<HTMLSpanElement>(null), go = useRef<HTMLButtonElement>(null);
  const [phase, setPhase] = useState<Phase>("ready"), [share, setShare] = useState(0), [status, setStatus] = useState<Status | null>(null), [open, setOpen] = useState(false), [hint, setHint] = useState(true), [copied, setCopied] = useState(false), [touch, setTouch] = useState(false);

  const start = async () => {
    const fingers = window.matchMedia("(pointer: coarse)").matches; setTouch(fingers); setPhase("loading"); setShare(0); cancel.current = new AbortController();
    try {
      const [{ StreetWalk }, { loadStreet }] = await Promise.all([import("@/lib/city/walk"), import("@/lib/city/pack")]), street = await loadStreet(`${files}strasse-2.bin`, part => setShare(part * .8), cancel.current.signal);
      if (!canvas.current || cancel.current.signal.aborted) return;
      setShare(.86); await new Promise(done => setTimeout(done, 60)); // let the bar appear before the device draws the facades
      const scene = new StreetWalk(canvas.current, street, { calm: calm(), touch: fingers, onStatus: setStatus, onArrive: () => { setPhase("arrived"); setHint(false); }, onLost: () => setPhase("failed") }); walk.current = scene;
      setShare(.95); await scene.warm(); if (cancel.current.signal.aborted) return; scene.start(); setPhase("walking");
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) { console.error(error); walk.current?.dispose(); walk.current = null; setPhase("failed"); } }
  };
  useEffect(() => () => { cancel.current?.abort(); walk.current?.dispose(); walk.current = null; }, []);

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
  const report = status?.report ?? null;

  return <div className="st-stage" data-phase={phase}>
    <canvas ref={canvas} aria-label="Strasse in Zürich in der Abendsonne. Eine Person mit grünem Kapuzenpullover folgt einem grünen Faden, zu Fuss oder auf einem grünen Velo. Autos fahren vorbei, auf den Trottoirs gehen Leute." onPointerDown={press} onPointerMove={drag} onPointerUp={release} onPointerCancel={release} />
    <span ref={pad} className="st-pad" aria-hidden="true"><span ref={knob} /></span>
    {(phase === "ready" || phase === "loading" || phase === "failed") && <div className="st-cover" style={{ backgroundImage: `linear-gradient(180deg, rgb(20 27 23 / 0) 38%, rgb(20 27 23 / .82)), url(${files}start.jpg)` }}><div>
      <h1>Lauf durch Zürich</h1>
      {phase === "failed" ? <><p role="alert">Dein Gerät konnte die Strasse nicht zeichnen. Versuch es nochmals oder nimm einen aktuellen Browser.</p><button className="button button-lime" onClick={start}>Nochmals versuchen</button></>
        : phase === "loading" ? <><p role="status">{share < .8 ? "Die Strasse wird geladen." : "Dein Gerät baut die Häuser auf."}</p><progress max={1} value={share} aria-label="Fortschritt" /></>
          : <><p>Eine echte Strasse im Kreis 4, bis zum Helvetiaplatz. Zu Fuss oder mit dem Velo, gezeichnet von deinem eigenen Gerät.</p><button className="button button-lime" onClick={start}>Loslaufen</button><small>Lädt etwa 2 MB</small></>}
    </div></div>}
    {moving && <>
      <button className="st-pace" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="st-values"><Gauge size={17} aria-hidden="true" />{report ? `${report.average} Bilder/s` : "misst …"}</button>
      {open && <section className="st-values" id="st-values" aria-label="Messwerte"><button className="st-close" onClick={() => setOpen(false)} aria-label="Messwerte schliessen"><X size={18} aria-hidden="true" /></button><Values report={report} />{report && <button className="button" onClick={() => copy(report)}>{copied ? "Kopiert" : "Werte kopieren"}</button>}</section>}
      {phase === "walking" && <div className="st-bar">{status?.edge ? <p role="status">Hier endet das Probestück. Dreh dich um.</p> : hint ? <p>{touch ? "Linker Daumen läuft, rechter schaut sich um." : "Pfeiltasten laufen, Umschalttaste rennt, Maus schaut sich um. E steigt aufs Velo."}</p> : status && <p>Noch {status.left} m{status.bike === "on" && `, ${Math.round(status.speed * 3.6)} km/h`}</p>}{status?.bike && <button className="button st-bike" onClick={mount}><Bike size={19} aria-hidden="true" />{status.bike === "on" ? "Absteigen" : "Aufs Velo"}</button>}<button ref={go} className="button button-lime" onClick={lead} aria-pressed={!!status?.follow}><Footprints size={18} aria-hidden="true" />{!status?.follow ? "Dem Faden folgen" : status.bike === "on" ? "Selber lenken" : "Selber laufen"}</button></div>}
      {phase === "arrived" && <section className="st-end" aria-label="Angekommen"><h2>Angekommen am Helvetiaplatz</h2><p>{report ? verdict(report) : "Das war das Probestück."}</p><Values report={report} /><div>{report && <button className="button button-lime" onClick={() => copy(report)}>{copied ? "Kopiert" : "Werte kopieren"}</button>}<button className="button" onClick={() => { walk.current?.again(); setPhase("walking"); }}>Nochmals laufen</button></div></section>}
    </>}
    <footer className="st-foot"><a href={home}>Gymora</a><span>Häuser echt, Fassaden erfunden. Geodaten © <a href="https://www.swisstopo.admin.ch" target="_blank" rel="noreferrer">swisstopo</a></span></footer>
  </div>;
}
function Values({ report }: { report: Report | null }) {
  if (!report) return <p>Nach ein paar Sekunden stehen hier die Messwerte.</p>;
  return <dl><div><dt>Bilder pro Sekunde</dt><dd>{report.average}</dd></div><div><dt>Langsame Stellen</dt><dd>{report.slow}</dd></div><div><dt>Qualität</dt><dd>{report.quality}</dd></div><div><dt>Bildgrösse</dt><dd>{report.size}</dd></div><div><dt>Grafik</dt><dd>{report.graphics}</dd></div></dl>;
}
