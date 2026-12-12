"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CircleHelp, Clock3, MapPin, Monitor, RefreshCw, ShieldCheck, Signal } from "lucide-react";
import { forecastHint, type ForecastHour } from "@/lib/portal/usage";

type Device = { id: string; gym_id?: string; name: string; category: string; zone_polygon?: Array<[number, number]>; occupancy: "available" | "occupied" | "clearing" | "offline"; confidence?: number | null; occupied_since?: string | null; last_observed_at?: string | null; camera_online?: boolean; camera?: { id: string; name: string } | null; gym?: { name?: string; city?: string } | null };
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
const label: Record<Device["occupancy"], string> = { available: "Frei", occupied: "Belegt", clearing: "Wird bald frei", offline: "Keine Kameradaten" };

export function LiveFloorBoard({ audience }: { audience: "admin" | "gym" | "member" }) {
  const [devices, setDevices] = useState<Device[]>(demo);
  const [connected, setConnected] = useState(false);
  const [forecast, setForecast] = useState<Record<string, ForecastHour[]>>({});
  const forecastLoadedAt = useRef(0);
  const [demoMode, setDemoMode] = useState(true);
  const [updated, setUpdated] = useState<Date | null>(null); // set on the client only: avoids a server/client time mismatch
  const [filter, setFilter] = useState("all");
  const [cameraFilter, setCameraFilter] = useState("all");
  const [gymFilter, setGymFilter] = useState("all");
  const [demoRunning, setDemoRunning] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupMessage, setSetupMessage] = useState("");
  const [gymId, setGymId] = useState("");
  const [cameraId, setCameraId] = useState("");
  const [cameraName, setCameraName] = useState("Trainingsfläche Kamera 1");
  const [deviceName, setDeviceName] = useState("");
  const [deviceCategory, setDeviceCategory] = useState("Cardio");
  const [polygon, setPolygon] = useState("[[0.12,0.35],[0.38,0.35],[0.38,0.9],[0.12,0.9]]");
  const [saving, setSaving] = useState(false);
  const [referenceImage, setReferenceImage] = useState<HTMLImageElement | null>(null);
  const [zonePoints, setZonePoints] = useState<Array<[number, number]>>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gyms, setGyms] = useState<GymOption[]>([{ id: "demo-gym", name: "Gymora Demo Studio", city: "Dietikon" }]);
  const [cameras, setCameras] = useState<CameraOption[]>([{ id: "demo-cam-1", gym_id: "demo-gym", name: "Cardio · Eingang" }, { id: "demo-cam-2", gym_id: "demo-gym", name: "Kraftbereich · Mitte" }]);
  useEffect(() => {
    try { setGymFilter(window.localStorage.getItem(GYM_FILTER_KEY) ?? "all"); } catch { /* storage blocked: keep "all" */ }
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        // The typical load per hour changes slowly: fetch it with the first request and then every 10 minutes.
        const withForecast = Date.now() - forecastLoadedAt.current > 600_000;
        const response = await fetch(withForecast ? "/api/live-floor?forecast=1" : "/api/live-floor", { cache: "no-store" });
        if (!response.ok) throw new Error("unavailable");
        const result = await response.json();
        if (!active) return;
        setDevices(result.devices ?? []); setConnected((result.devices ?? []).some((d: Device) => d.camera_online)); setGyms(result.gyms ?? []); setCameras(result.cameras ?? []); setDemoMode(false); setUpdated(new Date());
        if (withForecast) { forecastLoadedAt.current = Date.now(); setForecast(result.forecast ?? {}); }
      } catch { if (active) setConnected(false); }
    };
    void load(); const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !referenceImage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const scale = Math.min(1, 1200 / referenceImage.naturalWidth, 760 / referenceImage.naturalHeight);
    canvas.width = Math.round(referenceImage.naturalWidth * scale);
    canvas.height = Math.round(referenceImage.naturalHeight * scale);
    ctx.drawImage(referenceImage, 0, 0, canvas.width, canvas.height);
    if (zonePoints.length) {
      ctx.beginPath();
      zonePoints.forEach(([x, y], i) => i ? ctx.lineTo(x * canvas.width, y * canvas.height) : ctx.moveTo(x * canvas.width, y * canvas.height));
      if (zonePoints.length >= 3) ctx.closePath();
      ctx.fillStyle = "rgba(184,255,80,.22)"; ctx.strokeStyle = "#b8ff50"; ctx.lineWidth = 3;
      ctx.fill(); ctx.stroke();
      zonePoints.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(x * canvas.width, y * canvas.height, 6, 0, Math.PI * 2); ctx.fillStyle = "#c9ff62"; ctx.fill(); ctx.fillStyle = "#18231b"; ctx.font = "bold 12px sans-serif"; ctx.fillText(String(i + 1), x * canvas.width + 9, y * canvas.height - 7); });
    }
  }, [referenceImage, zonePoints]);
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
  const shown = useMemo(() => gymDevices.filter(d => (filter === "all" || d.occupancy === filter) && (cameraFilter === "all" || d.camera?.id === cameraFilter)), [gymDevices, filter, cameraFilter]);
  const counts = useMemo(() => gymDevices.reduce((a, d) => { a[d.occupancy]++; return a; }, { available: 0, occupied: 0, clearing: 0, offline: 0 }), [gymDevices]);
  const grouped = useMemo(() => {
    const map = new Map<string, Device[]>();
    shown.forEach(device => {
      const cameraName = device.camera?.name ?? "Kamera nicht zugeordnet";
      const gymName = device.gym?.name ?? (audience === "member" ? "Gymora Demo Studio" : "Studio");
      const key = `${gymName} · ${cameraName}`;
      map.set(key, [...(map.get(key) ?? []), device]);
    });
    return [...map.entries()];
  }, [shown, audience]);
  async function saveSetup(action: "create_camera" | "create_device") {
    setSaving(true); setSetupMessage("");
    try {
      const body = action === "create_camera" ? { action, gym_id: gymId, name: cameraName, source_kind: "rtsp" } : { action, gym_id: gymId, camera_id: cameraId, name: deviceName, category: deviceCategory, zone_polygon: zonePoints.length >= 3 ? zonePoints : JSON.parse(polygon) };
      const response = await fetch("/api/live-floor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Speichern fehlgeschlagen");
      if (action === "create_camera") setCameraId(result.camera.id);
      setSetupMessage(action === "create_camera" ? `Kamera angelegt · ID ${result.camera.id}` : `Gerät „${result.device.name}“ angelegt. Zone muss noch an das Kamerabild angepasst werden.`);
      if (action === "create_device") setDeviceName("");
      void fetch("/api/live-floor", { cache: "no-store" }).then(r => r.json()).then(d => { setDevices(d.devices ?? []); setGyms(d.gyms ?? []); setCameras(d.cameras ?? []); });
    } catch (error) { setSetupMessage(error instanceof Error ? error.message : "Ein Fehler ist aufgetreten"); }
    finally { setSaving(false); }
  }
  function addZonePoint(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!referenceImage || !canvasRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setZonePoints(points => [...points, [Number(x.toFixed(4)), Number(y.toFixed(4))]]);
  }
  function downloadCameraConfig(camera: CameraOption) {
    const config = { camera_id: camera.id, devices: devices.filter(device => device.camera?.id === camera.id && device.zone_polygon?.length).map(device => ({ device_id: device.id, name: device.name, polygon: device.zone_polygon })) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `gymora-zones-${camera.id}.json`; link.click(); URL.revokeObjectURL(url);
  }
  const title = audience === "member" ? "Finde dein freies Gerät." : audience === "gym" ? "Live Floor im Studio" : "Gymora Live Floor";
  return <div className="lf-board">
    <header className="lf-heading"><div><p className="lf-eyebrow"><Camera size={14}/> KAMERA-ZONEN · GERÄTE-STATUS</p><h1>{title}</h1><p>{audience === "member" ? (demoMode ? "Gerätestatus im Demo-Studio · anonym ausgewertet" : "Gerätestatus deiner Partner-Gyms · anonym ausgewertet") : "Kamerazonen überwachen und Belegung auf einen Blick steuern."}</p></div><div className="lf-controls"><span className={`lf-connection ${connected ? "is-live" : "is-demo"}`}><i/>{connected ? "Live verbunden" : demoMode ? "Demo-Ansicht" : "Kamera offline"}</span>{demoMode && <button className="lf-demo-button" onClick={() => setDemoRunning(running => !running)}>{demoRunning ? "Demo pausieren" : "Statuswechsel vorführen"}</button>}<span className="lf-time"><RefreshCw size={13}/> {updated ? updated.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "–"}</span></div></header>
    {demoMode && <div className="lf-notice"><CircleHelp size={16}/><span><b>Beispieldaten</b> · Live-Erkennung startet, sobald Kamerastream, Zonen und Inference-Worker verbunden sind.</span></div>}
    <section className="lf-stats"><article><span>Freie Geräte</span><b>{counts.available}</b><small>Jetzt verfügbar</small></article><article><span>Belegt</span><b>{counts.occupied}</b><small>Aktuell genutzt</small></article><article><span>Bald frei</span><b>{counts.clearing}</b><small>Freigabe erkannt</small></article><article><span>Kamera offline</span><b>{gymCameras.filter(camera => !camera.enabled || !camera.last_seen_at || Date.now() - Date.parse(camera.last_seen_at) >= 20000).length}</b><small>von {gymCameras.length} Quellen · Signal prüfen</small></article></section>
    <section className="lf-camera-overview"><div className="lf-camera-overview-head"><div><p className="lf-eyebrow"><Camera size={14}/> KAMERAQUELLEN</p><h2>Alle Perspektiven im Überblick</h2></div><span>{gymCameras.length} Quellen · {new Set(gymDevices.map(device => device.gym_id)).size} Studios</span></div><div className="lf-camera-cards">{gymCameras.map(camera => { const live = Boolean(camera.enabled && camera.last_seen_at && Date.now() - Date.parse(camera.last_seen_at) < 20000); const connectedDevices = devices.filter(device => device.camera?.id === camera.id); const zoned = connectedDevices.filter(device => device.zone_polygon?.length); return <article key={camera.id}><div><Camera size={17}/><b>{camera.name}</b><i className={live ? "online" : "offline"}/></div><p>{gyms.find(g => g.id === camera.gym_id)?.name ?? "Studio"}</p><small>{connectedDevices.length} Geräte · {connectedDevices.filter(d => d.occupancy === "available").length} frei · {connectedDevices.filter(d => d.occupancy === "occupied").length} belegt</small>{audience !== "member" && <button type="button" disabled={!zoned.length} onClick={() => downloadCameraConfig(camera)}>Worker-Konfiguration laden ({zoned.length} Zonen)</button>}</article>; })}{gymCameras.length === 0 && <p className="lf-empty">Noch keine Kameras eingerichtet.</p>}</div></section>
    <section className="lf-main-grid"><div className="lf-device-panel"><div className="lf-panel-head"><div><h2>{audience === "admin" ? "Geräte nach Standort & Kamera" : "Geräte nach Bereich"}</h2><p>{gymDevices.length} Geräte · Statusaktualisierung alle 5 Sekunden</p></div><div className="lf-filter-row">{studioOptions.length > 1 && <select value={activeGym} onChange={e => chooseGym(e.target.value)} aria-label="Studio auswählen"><option value="all">Alle Studios</option>{studioOptions.map(gym => <option key={gym.id} value={gym.id}>{gym.name}{gym.city ? ` · ${gym.city}` : ""}</option>)}</select>}<select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Geräte nach Status filtern"><option value="all">Alle Status</option><option value="available">Freie Geräte</option><option value="occupied">Belegt</option><option value="clearing">Bald frei</option><option value="offline">Offline</option></select><select value={cameraFilter} onChange={e => setCameraFilter(e.target.value)} aria-label="Kamerabereich auswählen"><option value="all">Alle Kamerabereiche</option>{gymCameras.map(camera => <option key={camera.id} value={camera.id}>{camera.name}</option>)}</select></div></div><div className="lf-device-list">{grouped.map(([group, groupDevices])=><section className="lf-device-group" key={group}><h3><Camera size={14}/>{group}<span>{groupDevices.filter(d=>d.occupancy==="available").length} frei</span></h3>{groupDevices.map(device => <article className="lf-device" key={device.id}><span className={`lf-dot ${device.occupancy}`}/><div className="lf-device-name"><b>{device.name}</b><small>{device.category}{audience === "admin" && device.gym?.city ? ` · ${device.gym.city}` : ""}</small>{(() => { const hint = forecastHint(forecast[device.id], new Date().getHours()); return hint ? <small className={`lf-device-hint ${hint.includes("oft belegt") ? "is-busy" : ""}`}>{hint}</small> : null; })()}</div><span className={`lf-status ${device.occupancy}`}>{label[device.occupancy]}</span>{device.occupancy === "occupied" && <span className="lf-duration"><Clock3 size={13}/> In Nutzung</span>}</article>)}</section>)}{!shown.length && <p className="lf-empty">Keine Geräte in diesem Status.</p>}</div></div>
      <aside className="lf-side"><article className="lf-camera-card"><div className="lf-camera-graphic"><Camera size={32}/><span className={connected ? "online" : ""}/></div><div><p className="lf-eyebrow">KAMERA-STATUS</p><h3>{connected ? "Stream verbunden" : "Noch kein Stream"}</h3><p>{connected ? "Letztes Signal gerade empfangen" : "RTSP-Quelle und Zone im Studioportal einrichten"}</p></div><Signal size={17}/></article><article className="lf-privacy"><ShieldCheck size={19}/><div><b>Datensparsam konzipiert</b><p>Nur anonyme Zonenbelegung und Zeitstempel. Keine Gesichtserkennung, keine gespeicherten Videobilder.</p></div></article>{audience !== "member" && <><button className="lf-config-link" onClick={() => setSetupOpen(!setupOpen)}><Monitor size={16}/> {setupOpen ? "Einrichtung schliessen" : "Kamera & Geräte einrichten"} <MapPin size={15}/></button>{setupOpen && <section className="lf-setup"><p>Einmalige Einrichtung</p><label>Studio<select value={gymId} onChange={e => { setGymId(e.target.value); setCameraId(""); }}><option value="">Studio auswählen</option>{gyms.map(g => <option key={g.id} value={g.id}>{g.name}{g.city ? ` · ${g.city}` : ""}</option>)}</select></label><label>Kamera für Gerät<select value={cameraId} onChange={e => setCameraId(e.target.value)}><option value="">Neue Kamera oder vorhandene wählen</option>{cameras.filter(c => c.gym_id === gymId).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div className="lf-form-actions"><input aria-label="Kameraname" value={cameraName} onChange={e => setCameraName(e.target.value)} placeholder="Kameraname"/><button disabled={saving || !gymId} onClick={() => void saveSetup("create_camera")}>Kamera anlegen</button></div><label>Gerätename<input value={deviceName} onChange={e => setDeviceName(e.target.value)} placeholder="z. B. Laufband 01"/></label><label>Kategorie<input value={deviceCategory} onChange={e => setDeviceCategory(e.target.value)} placeholder="Cardio, Kraft ..."/></label><label>Kamerabild als Vorlage<input type="file" accept="image/*" onChange={event => { const file = event.target.files?.[0]; if (!file) return; const img = new Image(); img.onload = () => { setReferenceImage(img); setZonePoints([]); }; img.src = URL.createObjectURL(file); }}/></label>{referenceImage && <><p className="lf-editor-hint">Klicke mindestens drei Punkte um den Gerätebereich. Das Bild bleibt in deinem Browser.</p><canvas ref={canvasRef} className="lf-zone-canvas" onClick={addZonePoint} aria-label="Kamerabild: Punkte für Gerätezone einzeichnen"/><div className="lf-zone-tools"><span>{zonePoints.length} Punkte</span><button type="button" onClick={() => setZonePoints(points => points.slice(0,-1))} disabled={!zonePoints.length}>Letzten Punkt entfernen</button><button type="button" onClick={() => setZonePoints([])} disabled={!zonePoints.length}>Zone löschen</button></div></>}<label>Zone als JSON (optional/manuell)<textarea value={zonePoints.length ? JSON.stringify(zonePoints) : polygon} onChange={e => { setZonePoints([]); setPolygon(e.target.value); }} rows={3}/></label><button disabled={saving || !gymId || !cameraId || !deviceName || (zonePoints.length < 3 && !polygon)} onClick={() => void saveSetup("create_device")}>Gerät mit Zone speichern</button>{setupMessage && <small>{setupMessage}</small>}<small>Mehrere Kameraquellen: pro Kamera eine Quelle anlegen; danach die Gerätebereiche einzeln markieren.</small></section>}</>}</aside></section>
    <footer className="lf-footer">{demoMode ? "Die Demo-Werte sind illustrativ und stammen nicht aus einer Kamera." : "Live-Werte stammen aus der Gymora-Geräte-Statusdatenbank."}</footer>
  </div>;
}
