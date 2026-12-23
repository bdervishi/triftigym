"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, ChevronRight, CircleHelp, Clock3, MonitorPlay, RefreshCw, ShieldCheck, Signal, SquareDashedMousePointer } from "lucide-react";
import { forecastHint, type ForecastHour } from "@/lib/portal/usage";
import { deviceLight, formatSince, withoutConnection, type Light } from "@/lib/live-floor/status";
import { timeoutSignal } from "@/lib/portal/timeout-signal";
import { downloadWorkerConfig, isValidZone } from "@/lib/live-floor/zones";
import { PoseCoach } from "@/components/pose-coach";
import { Badge, KpiGrid, PageHeader } from "@/components/portal/ui";
import { usePresentation } from "@/components/presentation-context";
import { isDemoMode } from "@/lib/demo/mode";

type Device = { id: string; gym_id?: string; name: string; category: string; zone_polygon?: Array<[number, number]>; occupancy: "available" | "occupied" | "clearing" | "offline"; confidence?: number | null; occupied_since?: string | null; max_minutes?: number | null; camera_id?: string | null; last_observed_at?: string | null; camera_online?: boolean; camera?: { id: string; name: string } | null; gym?: { name?: string; city?: string } | null };
type GymOption = { id: string; name: string; city?: string | null };
type CameraOption = { id: string; gym_id: string; name: string; enabled?: boolean; last_seen_at?: string | null };
const demo: Device[] = [
  { id: "demo-1", name: "Laufband 01", gym_id: "demo-gym", category: "Cardio", occupancy: "occupied", camera: { id: "demo-cam-1", name: "Cardio · Eingang" }, gym: { name: "Gymora Demo Studio", city: "Dietikon" } },
  { id: "demo-2", name: "Laufband 02", gym_id: "demo-gym", category: "Cardio", occupancy: "available", camera: { id: "demo-cam-1", name: "Cardio · Eingang" }, gym: { name: "Gymora Demo Studio", city: "Dietikon" } },
  { id: "demo-3", name: "Beinpresse", gym_id: "demo-gym", category: "Kraft", occupancy: "clearing", camera: { id: "demo-cam-2", name: "Kraftbereich · Mitte" }, gym: { name: "Gymora Demo Studio", city: "Dietikon" } },
  { id: "demo-4", name: "Brustpresse", gym_id: "demo-gym", category: "Kraft", occupancy: "available", camera: { id: "demo-cam-2", name: "Kraftbereich · Mitte" }, gym: { name: "Gymora Demo Studio", city: "Dietikon" } },
  { id: "demo-5", name: "Bike 04", gym_id: "demo-gym", category: "Cardio", occupancy: "offline", camera: { id: "demo-cam-1", name: "Cardio · Eingang" }, gym: { name: "Gymora Demo Studio", city: "Dietikon" } },
];
const GYM_FILTER_KEY = "gymora.liveFloor.gym";
// Traffic light → existing dot/chip classes: yellow covers "person just left" and "used longer than the limit".
const lightClass: Record<Light, Device["occupancy"]> = { green: "available", red: "occupied", yellow: "clearing", grey: "offline" };

const demoGyms: GymOption[] = [{ id: "demo-gym", name: "Gymora Demo Studio", city: "Dietikon" }];
const demoCameras: CameraOption[] = [{ id: "demo-cam-1", gym_id: "demo-gym", name: "Cardio · Eingang" }, { id: "demo-cam-2", gym_id: "demo-gym", name: "Kraftbereich · Mitte" }];

export function LiveFloorBoard({ audience }: { audience: "admin" | "gym" | "member" }) {
  const presenting = usePresentation();
  // Sample devices only in a presentation or the local demo build: real members and gyms never see invented equipment.
  const [devices, setDevices] = useState<Device[]>(isDemoMode ? demo : []);
  const [loadState, setLoadState] = useState<"loading" | "loaded" | "failed">("loading");
  const [connected, setConnected] = useState(false);
  const [forecast, setForecast] = useState<Record<string, ForecastHour[]>>({});
  const forecastLoadedAt = useRef(0);
  const [demoMode, setDemoMode] = useState(isDemoMode);
  const [updated, setUpdated] = useState<Date | null>(null); // set on the client only: avoids a server/client time mismatch
  const [filter, setFilter] = useState("all");
  const [cameraFilter, setCameraFilter] = useState("all");
  const [gymFilter, setGymFilter] = useState("all");
  const [demoRunning, setDemoRunning] = useState(false);
  const [gyms, setGyms] = useState<GymOption[]>(isDemoMode ? demoGyms : []);
  const [cameras, setCameras] = useState<CameraOption[]>(isDemoMode ? demoCameras : []);
  useEffect(() => {
    try { setGymFilter(window.localStorage.getItem(GYM_FILTER_KEY) ?? "all"); } catch { /* storage blocked: keep "all" */ }
  }, []);
  useEffect(() => {
    // Presentation: stay on the sample studio, never show a real gym's floor.
    if (presenting) { setDevices(demo); setGyms(demoGyms); setCameras(demoCameras); setForecast({}); setConnected(false); setDemoMode(true); setLoadState("loaded"); setUpdated(new Date()); return; }
    // Leaving a presentation: drop its sample studio before the real data arrives.
    if (!isDemoMode) { setDevices([]); setGyms([]); setCameras([]); setDemoMode(false); setLoadState("loading"); }
    let active = true;
    let loadedAt: number | null = null;
    const load = async () => {
      try {
        // The typical load per hour changes slowly: fetch it with the first request and then every 10 minutes.
        const withForecast = Date.now() - forecastLoadedAt.current > 600_000;
        const response = await fetch(withForecast ? "/api/live-floor?forecast=1" : "/api/live-floor", { cache: "no-store", signal: timeoutSignal(10_000) });
        if (!response.ok) throw new Error("unavailable");
        const result = await response.json();
        if (!active) return;
        loadedAt = Date.now();
        setDevices(result.devices ?? []); setConnected((result.devices ?? []).some((d: Device) => d.camera_online)); setGyms(result.gyms ?? []); setCameras(result.cameras ?? []); setDemoMode(false); setLoadState("loaded"); setUpdated(new Date());
        if (withForecast) { forecastLoadedAt.current = Date.now(); setForecast(result.forecast ?? {}); }
      } catch {
        // Keep the last real values for a moment, then show them as unknown; the local demo build falls back to its sample studio.
        if (!active) return;
        setConnected(false);
        if (isDemoMode) { setDemoMode(true); setLoadState("loaded"); } else { setDevices(shown => withoutConnection(shown, loadedAt, Date.now())); setLoadState(state => state === "loaded" ? state : "failed"); }
      }
    };
    void load(); const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [presenting]);
  useEffect(() => {
    if (!demoMode || !demoRunning) return;
    let frame = 0;
    const sequence: Device["occupancy"][][] = [
      ["available", "occupied", "clearing", "available", "offline"],
      ["occupied", "clearing", "available", "occupied", "available"],
      ["clearing", "available", "occupied", "clearing", "available"],
    ];
    const timer = window.setInterval(() => {
      const statuses = sequence[frame++ % sequence.length];
      setDevices(current => current.map((device, index) => ({ ...device, occupancy: statuses[index % statuses.length] })));
      setUpdated(new Date());
    }, 2400);
    return () => window.clearInterval(timer);
  }, [demoMode, demoRunning]);
  const studioOptions = useMemo(() => gyms.filter(gym => devices.some(device => device.gym_id === gym.id)), [gyms, devices]);
  const activeGym = studioOptions.some(gym => gym.id === gymFilter) ? gymFilter : "all";
  const gymDevices = useMemo(() => activeGym === "all" ? devices : devices.filter(device => device.gym_id === activeGym), [devices, activeGym]);
  const gymCameras = useMemo(() => activeGym === "all" ? cameras : cameras.filter(camera => camera.gym_id === activeGym), [cameras, activeGym]);
  function chooseGym(value: string) {
    setGymFilter(value); setCameraFilter("all");
    try { window.localStorage.setItem(GYM_FILTER_KEY, value); } catch { /* storage blocked: choice lasts for this visit */ }
  }
  // Timers need the client clock: before the first update (server render, demo) devices show no duration.
  const now = updated?.getTime() ?? null;
  const lightOf = (device: Device) => deviceLight(now === null ? { ...device, occupied_since: null } : device, now ?? 0);
  const shown = gymDevices.filter(d => (filter === "all" || lightClass[lightOf(d).light] === filter) && (cameraFilter === "all" || d.camera?.id === cameraFilter));
  const counts = gymDevices.reduce((a, d) => { a[lightClass[lightOf(d).light]]++; return a; }, { available: 0, occupied: 0, clearing: 0, offline: 0 });
  const grouped = useMemo(() => {
    const map = new Map<string, Device[]>();
    shown.forEach(device => {
      const cameraName = device.camera?.name ?? "Kamera nicht zugeordnet";
      const gymName = device.gym?.name ?? "Studio";
      const key = `${gymName} · ${cameraName}`;
      map.set(key, [...(map.get(key) ?? []), device]);
    });
    return [...map.entries()];
  }, [shown]);
  const camerasOffline = gymCameras.filter(camera => !camera.enabled || !camera.last_seen_at || Date.now() - Date.parse(camera.last_seen_at) >= 20000).length;
  const title = audience === "member" ? "Finde dein freies Gerät." : audience === "gym" ? "Live Floor im Studio" : "Gymora Live Floor";
  return <div className="lf-board">
    <PageHeader eyebrow={audience === "member" ? "Geräte" : "Live Floor"} title={title}
      description={audience === "member" ? (demoMode ? "Gerätestatus im Demo-Studio · anonym ausgewertet" : "Gerätestatus deiner Partner-Gyms · anonym ausgewertet") : "Kamerazonen überwachen und Belegung auf einen Blick steuern."}
      actions={<div className="lf-controls"><Badge tone={connected ? "good" : demoMode ? "warn" : loadState === "loading" ? "neutral" : "alert"}>{connected ? "Live verbunden" : demoMode ? "Demo-Ansicht" : loadState === "loading" ? "Wird geladen" : loadState === "failed" ? "Nicht erreichbar" : devices.length ? "Kamera offline" : "Nicht eingerichtet"}</Badge>{demoMode && <button className="ui-btn ui-btn-ghost" onClick={() => setDemoRunning(running => !running)}>{demoRunning ? "Demo pausieren" : "Statuswechsel vorführen"}</button>}<span className="lf-time"><RefreshCw size={13}/> {updated ? updated.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "–"}</span></div>} />
    {demoMode && <p className="ui-note"><CircleHelp size={16}/><span><b>Beispieldaten</b> · Live-Erkennung startet, sobald Kamerastream, Zonen und Inference-Worker verbunden sind.</span></p>}
    {!demoMode && loadState === "failed" && <p className="ui-note" role="alert"><CircleHelp size={16}/><span><b>Live Floor gerade nicht erreichbar.</b> Wir versuchen es alle 5 Sekunden erneut.</span></p>}
    {!demoMode && loadState === "loaded" && !devices.length && <p className="ui-note"><CircleHelp size={16}/><span>{audience === "member" ? <><b>Noch keine Geräte.</b> In deinen Studios ist der Live Floor noch nicht eingerichtet.</> : <><b>Noch keine Geräte.</b> Lege Kameras und Zonen an, damit der Live Floor Geräte zeigt.</>}</span></p>}
    <KpiGrid items={[
      { label: "Freie Geräte", value: counts.available, hint: "jetzt verfügbar", tone: "good" },
      { label: "Belegt", value: counts.occupied, hint: "aktuell genutzt", tone: "alert" },
      { label: "Bald frei", value: counts.clearing, hint: "Freigabe erkannt oder Höchstdauer erreicht", tone: "warn" },
      { label: "Kamera offline", value: camerasOffline, hint: `von ${gymCameras.length} Quellen · Signal prüfen`, tone: camerasOffline ? "alert" : "neutral" },
    ]} />
    {audience === "member" && <PoseCoach devices={gymDevices} demo={demoMode} />}
    <section className="ui-card lf-camera-overview"><div className="lf-camera-overview-head"><div><p className="ui-eyebrow">Kameraquellen</p><h2>Alle Perspektiven im Überblick</h2></div><span>{gymCameras.length} Quellen · {new Set(gymDevices.map(device => device.gym_id)).size} Studios</span></div><div className="lf-camera-cards">{gymCameras.map(camera => { const live = Boolean(camera.enabled && camera.last_seen_at && Date.now() - Date.parse(camera.last_seen_at) < 20000); const connectedDevices = devices.filter(device => device.camera?.id === camera.id); const zoned = connectedDevices.filter(device => isValidZone(device.zone_polygon)); return <article key={camera.id}><div><Camera size={17}/><b>{camera.name}</b><i className={live ? "online" : "offline"}/></div><p>{gyms.find(g => g.id === camera.gym_id)?.name ?? "Studio"}</p><small>{connectedDevices.length} Geräte · {connectedDevices.filter(d => d.occupancy === "available").length} frei · {connectedDevices.filter(d => d.occupancy === "occupied").length} belegt</small>{audience !== "member" && <button type="button" disabled={!zoned.length} onClick={() => downloadWorkerConfig(camera.id, connectedDevices)}>Worker-Konfiguration laden ({zoned.length} Zonen)</button>}</article>; })}{gymCameras.length === 0 && <p className="lf-empty">{loadState === "loaded" || demoMode ? "Noch keine Kameras eingerichtet." : "Kameras werden geladen …"}</p>}</div></section>
    <section className="lf-main-grid"><div className="lf-device-panel"><div className="lf-panel-head"><div><h2>{audience === "admin" ? "Geräte nach Standort & Kamera" : "Geräte nach Bereich"}</h2><p>{gymDevices.length} Geräte · Statusaktualisierung alle 5 Sekunden</p></div><div className="lf-filter-row">{studioOptions.length > 1 && <label className="ui-select"><select value={activeGym} onChange={e => chooseGym(e.target.value)} aria-label="Studio auswählen"><option value="all">Alle Studios</option>{studioOptions.map(gym => <option key={gym.id} value={gym.id}>{gym.name}{gym.city ? ` · ${gym.city}` : ""}</option>)}</select></label>}<label className="ui-select"><select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Geräte nach Status filtern"><option value="all">Alle Status</option><option value="available">Freie Geräte</option><option value="occupied">Belegt</option><option value="clearing">Bald frei / zu lange belegt</option><option value="offline">Offline</option></select></label><label className="ui-select"><select value={cameraFilter} onChange={e => setCameraFilter(e.target.value)} aria-label="Kamerabereich auswählen"><option value="all">Alle Kamerabereiche</option>{gymCameras.map(camera => <option key={camera.id} value={camera.id}>{camera.name}</option>)}</select></label></div></div><div className="lf-device-list">{grouped.map(([group, groupDevices])=><section className="lf-device-group" key={group}><h3><Camera size={14}/>{group}<span>{groupDevices.filter(d=>lightOf(d).light==="green").length} frei</span></h3>{groupDevices.map(device => { const light = lightOf(device); return <article className="lf-device" key={device.id}><span className={`lf-dot ${lightClass[light.light]}`}/><div className="lf-device-name"><b>{device.name}</b><small>{device.category}{audience === "admin" && device.gym?.city ? ` · ${device.gym.city}` : ""}</small>{(() => { const hint = forecastHint(forecast[device.id], new Date().getHours()); return hint ? <small className={`lf-device-hint ${hint.includes("oft belegt") ? "is-busy" : ""}`}>{hint}</small> : null; })()}</div><span className={`lf-status ${lightClass[light.light]}`}>{light.label}</span>{device.occupancy === "occupied" && <span className={`lf-duration ${light.state === "overdue" ? "is-overdue" : ""}`} title={device.max_minutes ? `Höchstdauer ${device.max_minutes} Min.` : undefined}><Clock3 size={13}/> {light.minutes !== null ? formatSince(light.minutes) : "In Nutzung"}</span>}</article>; })}</section>)}{!shown.length && <p className="lf-empty">{loadState === "loading" && !demoMode ? "Geräte werden geladen …" : gymDevices.length ? "Keine Geräte in diesem Status." : "Noch keine Geräte eingerichtet."}</p>}</div></div>
      <aside className="lf-side"><article className="lf-camera-card"><div className="lf-camera-graphic"><Camera size={32}/><span className={connected ? "online" : ""}/></div><div><p className="lf-eyebrow">KAMERA-STATUS</p><h3>{connected ? "Stream verbunden" : "Noch kein Stream"}</h3><p>{connected ? "Letztes Signal gerade empfangen" : "RTSP-Quelle und Zone im Studioportal einrichten"}</p></div><Signal size={17}/></article><article className="lf-privacy"><ShieldCheck size={19}/><div><b>Datensparsam konzipiert</b><p>Nur anonyme Zonenbelegung und Zeitstempel. Keine Gesichtserkennung, keine gespeicherten Videobilder.</p></div></article>{audience !== "member" && <><Link className="lf-config-link" href={`/${audience}/zones`}><SquareDashedMousePointer size={16}/> Zonen & Kameras einrichten <ChevronRight size={15}/></Link><Link className="lf-config-link" href={`/${audience}/display`}><MonitorPlay size={16}/> Eingangs-Display öffnen <ChevronRight size={15}/></Link></>}</aside></section>
    <footer className="lf-footer">{demoMode ? "Die Demo-Werte sind illustrativ und stammen nicht aus einer Kamera." : "Live-Werte stammen aus der Gymora-Geräte-Statusdatenbank."}</footer>
  </div>;
}
