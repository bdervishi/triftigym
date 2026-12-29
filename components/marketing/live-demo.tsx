"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { DEMO_MACHINES, DEMO_START, leaveOverdue, demoClock, demoLight, toggleMachine, type Visits } from "@/lib/live-floor/showcase";
import { formatSince } from "@/lib/live-floor/status";

/** The ceiling camera of the sample studio. Tapping a machine sends a figure there, and the board follows. */
export function LiveDemo({ children }: { children: React.ReactNode }) {
  const [minute, setMinute] = useState(0);
  const [visits, setVisits] = useState<Visits>(DEMO_START);
  const [paused, setPaused] = useState(false);
  const [seen, setSeen] = useState(true);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!root.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const running = !paused && seen;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setMinute(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [running]);
  useEffect(() => { setVisits(previous => leaveOverdue(previous, minute)); }, [minute]);

  const machines = DEMO_MACHINES.map(machine => ({ ...machine, ...demoLight(visits[machine.id], machine.limit, minute), present: visits[machine.id]?.until === undefined && visits[machine.id] !== undefined }));
  const count = (light: string) => machines.filter(machine => machine.light === light).length;
  const tap = (id: string) => setVisits(previous => toggleMachine(previous, id, minute));

  return <section className="lv-hero" ref={root}>
    <div className="lv-intro">{children}</div>
    <div className="lv-picture">
      <Image src="/szenen/kamera/leer.webp" alt="Blick der Deckenkamera auf Laufbänder und Bikes im Beispielstudio" width={1400} height={1320} sizes="(max-width: 960px) 100vw, 620px" priority />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{machines.map(machine => <polygon key={machine.id} className={`is-${machine.light}`} points={machine.zone.map(point => point.join(",")).join(" ")} vectorEffect="non-scaling-stroke" />)}</svg>
      {machines.map(machine => { const [left, top, width, height] = machine.box, box = { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` } as CSSProperties;
        // eslint-disable-next-line @next/next/no-img-element -- small cut-outs that must sit exactly on the picture
        return <button key={machine.id} type="button" tabIndex={-1} aria-hidden="true" style={box} onClick={() => tap(machine.id)}><img src={`/szenen/kamera/${machine.id}.webp`} alt="" className={machine.present ? "is-here" : ""} draggable={false} /></button>; })}
      <small>Erfundenes Studio, am Computer erzeugt</small>
    </div>
    <div className="lv-board">
      <header><h2>Geräte jetzt</h2><time>{demoClock(minute)}</time></header>
      <p className="lv-counts"><span className="is-green"><b>{count("green")}</b> frei</span><span className="is-red"><b>{count("red")}</b> belegt</span><span className="is-yellow"><b>{count("yellow")}</b> bald frei</span></p>
      <div className="lv-list">{machines.map(machine => <button key={machine.id} type="button" aria-pressed={machine.present} className={`is-${machine.light}`} onClick={() => tap(machine.id)}>
        <b>{machine.name}</b><span>{machine.label}{machine.minutes !== null && <> {formatSince(machine.minutes)}</>}</span></button>)}</div>
      <div className="lv-time"><p>Im Zeitraffer: Eine Sekunde ist eine Minute.</p><button type="button" onClick={() => setPaused(value => !value)}>{paused ? <><Play size={16} aria-hidden="true" /> Weiter</> : <><Pause size={16} aria-hidden="true" /> Anhalten</>}</button></div>
    </div>
  </section>;
}
