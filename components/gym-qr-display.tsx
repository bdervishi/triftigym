"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, QrCode, RefreshCw } from "lucide-react";
import { usePresentation } from "@/components/portal-content";

type Location = { id: string; name: string; city: string; active: boolean; gym_name: string; gym_status: string | null };
type Issued = { svg: string; token: string; validUntil: string; refreshAfterSeconds: number };

/** Reception display: rotating check-in QR code for one location. Members scan it with their phone camera. */
export function GymQrDisplay() {
  const presenting = usePresentation();
  const [locations, setLocations] = useState<Location[] | null>(null);
  const [locationId, setLocationId] = useState("");
  const [running, setRunning] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (presenting) return;
    fetch("/api/gym/qr", { cache: "no-store" }).then(async response => {
      const body = await response.json(); if (!response.ok) throw new Error(body.error);
      setLocations(body.locations);
      const usable = (body.locations as Location[]).filter(location => location.active && location.gym_status === "approved");
      if (usable.length === 1) setLocationId(usable[0].id);
    }).catch(failure => setError(failure instanceof Error && failure.message ? failure.message : "Standorte konnten nicht geladen werden."));
  }, [presenting]);

  const issue = useCallback(async () => {
    try {
      const response = await fetch("/api/gym/qr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationId }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Code konnte nicht erzeugt werden.");
      setIssued(body); setError("");
      return body.refreshAfterSeconds as number;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Code konnte nicht erzeugt werden.");
      return 15; // retry soon; the previous code stays valid until it expires
    }
  }, [locationId]);

  useEffect(() => {
    if (!running || !locationId) return;
    let timer: number | undefined; let active = true;
    const cycle = async () => { const seconds = await issue(); if (active) timer = window.setTimeout(cycle, seconds * 1000); };
    void cycle();
    return () => { active = false; window.clearTimeout(timer); };
  }, [running, locationId, issue]);

  useEffect(() => { if (!running) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [running]);

  if (presenting) return <section className="portal-empty"><QrCode size={40} aria-hidden="true" /><h3>Check-in-QR-Code</h3><p>In der Vorführung werden keine echten Codes erzeugt. Wechsle in die Live-Daten, um die Anzeige für einen Standort zu starten.</p></section>;

  const location = locations?.find(item => item.id === locationId);
  const secondsLeft = issued ? Math.max(0, Math.round((Date.parse(issued.validUntil) - now) / 1000)) : 0;
  return <div className="gym-qr">
    {!running && <section className="portal-card">
      <h3>Check-in-Code am Empfang anzeigen</h3>
      <p>Mitglieder scannen den Code mit der Handykamera und checken in der App ein. Der Code erneuert sich jede Minute; ein abfotografierter Code ist nach wenigen Minuten wertlos.</p>
      {locations === null && !error && <p role="status">Standorte werden geladen …</p>}
      {locations?.length === 0 && <p>Dir ist noch kein Standort zugeordnet. Bitte wende dich an Gymora.</p>}
      {!!locations?.length && <label>Standort<select value={locationId} onChange={event => setLocationId(event.target.value)}>
        <option value="">Standort wählen</option>
        {locations.map(item => <option key={item.id} value={item.id} disabled={!item.active || item.gym_status !== "approved"}>{item.gym_name} · {item.name}{item.city ? ` (${item.city})` : ""}{item.gym_status !== "approved" ? " – Gym noch nicht freigegeben" : !item.active ? " – Standort inaktiv" : ""}</option>)}
      </select></label>}
      {error && <p role="alert" className="form-message error">{error}</p>}
      <button className="button button-lime" disabled={!locationId} onClick={() => { setIssued(null); setError(""); setRunning(true); }}><QrCode size={17} /> Anzeige starten</button>
    </section>}
    {running && <section className="portal-card gym-qr-stage" ref={frame}>
      <div className="gym-qr-head"><div><p className="eyebrow">CHECK-IN · {location?.gym_name ?? "Gym"}</p><h3>{location?.name ?? "Standort"}</h3></div>
        <div style={{ display: "flex", gap: 8 }}><button className="button button-outline button-sm" onClick={() => void frame.current?.requestFullscreen?.()}><Maximize2 size={15} /> Vollbild</button><button className="button button-outline button-sm" onClick={() => { setRunning(false); setIssued(null); if (document.fullscreenElement) void document.exitFullscreen(); }}>Beenden</button></div></div>
      {issued ? /* eslint-disable-next-line @next/next/no-img-element -- generated data: SVG, nothing for next/image to optimise */
        <img className="gym-qr-code" src={`data:image/svg+xml;utf8,${encodeURIComponent(issued.svg)}`} alt="Check-in-QR-Code dieses Standorts" /> : <p role="status">Code wird erzeugt …</p>}
      <p className="gym-qr-hint">Mit der Handykamera scannen, in der Gymora-App einchecken, nach dem Training auschecken.</p>
      {issued && <p className="fine-print"><RefreshCw size={12} /> Neuer Code automatisch · dieser gilt noch {secondsLeft} s</p>}
      {error && <p role="alert" className="form-message error">{error} Neuer Versuch in Kürze.</p>}
    </section>}
  </div>;
}
