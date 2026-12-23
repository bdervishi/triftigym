"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, QrCode, RefreshCw } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/portal/ui";
import { useWakeLock } from "@/components/portal/use-wake-lock";
import { QR_VALID_SECONDS } from "@/lib/domain/billing";
import { timeoutSignal } from "@/lib/portal/timeout-signal";

type Location = { id: string; name: string; city: string; active: boolean; gym_name: string; gym_status: string | null };
/** `requestedAt` and `expiresAt` are times of this device, so a wrongly set clock on the tablet does no harm. */
type Issued = { svg: string; shortCode?: string | null; requestedAt: number; expiresAt: number };
/** Location this device is showing: after a restart or a power cut the display continues by itself. */
const RUNNING_KEY = "gymora.qr.location";
const remember = (id: string | null) => { try { if (id) window.localStorage.setItem(RUNNING_KEY, id); else window.localStorage.removeItem(RUNNING_KEY); } catch { /* storage blocked */ } };
const remembered = () => { try { return window.localStorage.getItem(RUNNING_KEY); } catch { return null; } };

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
    let timer: number | undefined; let active = true; let refused = false;
    const load = () => fetch("/api/gym/qr", { cache: "no-store", signal: timeoutSignal(15_000) }).then(async response => {
      refused = response.status >= 400 && response.status < 500;
      const body = await response.json(); if (!response.ok) throw new Error(body.error);
      if (!active) return;
      setLocations(body.locations); setError("");
      const usable = (body.locations as Location[]).filter(location => location.active && location.gym_status === "approved");
      const last = usable.find(location => location.id === remembered());
      if (last) { setLocationId(last.id); setRunning(true); }
      else if (usable.length === 1) setLocationId(usable[0].id);
    }).catch(() => {
      if (!active) return;
      setError(refused ? "Bitte neu anmelden, um Check-in-Codes anzuzeigen." : "Keine Verbindung. Neuer Versuch in wenigen Sekunden.");
      if (!refused) timer = window.setTimeout(load, 10_000);
    });
    void load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [presenting]);

  const issue = useCallback(async () => {
    const requestedAt = Date.now();
    try {
      const response = await fetch("/api/gym/qr", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ locationId }), signal: timeoutSignal(15_000) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Code konnte nicht erzeugt werden.");
      setIssued({ svg: body.svg, shortCode: body.shortCode, requestedAt, expiresAt: requestedAt + QR_VALID_SECONDS * 1000 }); setError("");
      return body.refreshAfterSeconds as number;
    } catch (failure) {
      setError(failure instanceof Error && !["TypeError", "TimeoutError", "SyntaxError"].includes(failure.name) ? failure.message : "Keine Verbindung.");
      return 15; // retry soon; the previous code stays valid until it expires
    }
  }, [locationId]);

  useEffect(() => {
    if (!running || !locationId) return;
    let timer: number | undefined; let active = true; let busy = false; let nextAt = 0;
    const cycle = async () => {
      if (busy) return;
      busy = true; window.clearTimeout(timer);
      const seconds = await issue();
      busy = false; nextAt = Date.now() + seconds * 1000;
      if (active) timer = window.setTimeout(cycle, seconds * 1000);
    };
    // Timers stand still while a tablet sleeps: catch up as soon as it wakes or the network is back.
    const wake = () => { setNow(Date.now()); if (document.visibilityState === "visible" && Date.now() >= nextAt) void cycle(); };
    const online = () => void cycle();
    void cycle();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", online);
    return () => { active = false; window.clearTimeout(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", online); };
  }, [running, locationId, issue]);

  useEffect(() => { if (!running) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [running]);
  useWakeLock(running);

  const header = <PageHeader eyebrow="Studio" title="QR-Check-in" description="Zeige den rotierenden Check-in-Code am Empfang, auf einem Tablet oder Bildschirm." />;
  if (presenting) return <div className="ui-page">{header}<Card><EmptyState icon={<QrCode size={22} />} title="Check-in-QR-Code">In der Vorführung werden keine echten Codes erzeugt. Wechsle in die Live-Daten, um die Anzeige für einen Standort zu starten.</EmptyState></Card></div>;
  const location = locations?.find(item => item.id === locationId);
  const secondsLeft = issued ? Math.max(0, Math.round((issued.expiresAt - now) / 1000)) : 0;
  const valid = secondsLeft > 0;
  return <div className="ui-page gym-qr">{header}
    {!running && <section className="ui-card gym-qr-setup">
      <h2>Check-in-Code am Empfang anzeigen</h2>
      <p className="ui-muted">Mitglieder scannen den Code mit der Handykamera oder tippen den Kurzcode darunter in der App ein. Der Code erneuert sich jede Minute; ein abfotografierter Code ist nach wenigen Minuten wertlos.</p>
      {locations === null && !error && <Skeleton rows={2} />}
      {locations?.length === 0 && <p className="ui-note">Dir ist noch kein Standort zugeordnet. Bitte wende dich an Gymora.</p>}
      {!!locations?.length && <label className="gym-qr-field">Standort<span className="ui-select"><select value={locationId} onChange={event => setLocationId(event.target.value)}>
        <option value="">Standort wählen</option>
        {locations.map(item => <option key={item.id} value={item.id} disabled={!item.active || item.gym_status !== "approved"}>{item.gym_name} · {item.name}{item.city ? ` (${item.city})` : ""}{item.gym_status !== "approved" ? " – Gym noch nicht freigegeben" : !item.active ? " – Standort inaktiv" : ""}</option>)}
      </select></span></label>}
      {error && <div role="alert" className="ui-alert tone-alert"><p>{error}</p></div>}
      <button className="ui-btn ui-btn-primary" disabled={!locationId} onClick={() => { setIssued(null); setError(""); remember(locationId); setRunning(true); }}><QrCode size={17} /> Anzeige starten</button>
    </section>}
    {running && <section className="ui-card gym-qr-stage" ref={frame}>
      <div className="gym-qr-head"><div><p className="ui-eyebrow">Check-in · {location?.gym_name ?? "Gym"}</p><h2>{location?.name ?? "Standort"}</h2></div>
        <div className="lx-actions"><button className="ui-btn ui-btn-ghost" onClick={() => void frame.current?.requestFullscreen?.()}><Maximize2 size={15} /> Vollbild</button><button className="ui-btn ui-btn-ghost" onClick={() => { remember(null); setRunning(false); setIssued(null); setError(""); if (document.fullscreenElement) void document.exitFullscreen(); }}>Beenden</button></div></div>
      {issued && valid ? /* eslint-disable-next-line @next/next/no-img-element -- generated data: SVG, nothing for next/image to optimise */
        <img className="gym-qr-code" src={`data:image/svg+xml;utf8,${encodeURIComponent(issued.svg)}`} alt="Check-in-QR-Code dieses Standorts" /> : <p role="status" className="gym-qr-missing">{issued ? "Der letzte Code ist abgelaufen. Sobald die Verbindung wieder steht, erscheint hier ein neuer." : "Code wird erzeugt …"}</p>}
      {valid && issued?.shortCode && <p className="gym-qr-short" aria-label={`Code zum Eintippen: ${issued.shortCode}`}><span>oder Code eintippen</span><b>{issued.shortCode}</b></p>}
      {valid && <p className="gym-qr-hint">Mit der Handykamera scannen oder den Code in der Gymora-App eintippen, nach dem Training gleich auschecken.</p>}
      {valid && <p className="ui-muted gym-qr-timer"><RefreshCw size={12} /> Neuer Code automatisch · dieser gilt noch {secondsLeft} s</p>}
      {error && <div role="alert" className="ui-alert tone-alert"><p>{error} Neuer Versuch in Kürze.</p></div>}
    </section>}
  </div>;
}
