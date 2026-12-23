"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Check, Download, FileText, ImagePlus, MousePointer2, Pentagon, Plus, RectangleHorizontal, Save, Trash2, Undo2, X } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { PrivacySign } from "@/components/portal/privacy-sign";
import { WorkerKeysCard } from "@/components/portal/worker-keys-card";
import { Badge, Card, Drawer, EmptyState, PageHeader, Segmented, Skeleton } from "@/components/portal/ui";
import { useLiveFloor, useNow } from "@/components/portal/use-live-floor";
import { deviceLight, formatSince, suggestedMaxMinutes } from "@/lib/live-floor/status";
import type { LiveCamera, LiveDevice } from "@/lib/live-floor/demo";
import {
  ZONE_COLORS, centroid, deviceCameraId, downloadWorkerConfig, insertMidpoint, isValidZone, polygonArea, rectPolygon, roundPoint, translateZone,
  type Point,
} from "@/lib/live-floor/zones";

type Tool = "select" | "rect" | "poly";
type Zone = { key: string; deviceId: string | null; cameraId: string; name: string; category: string; maxMinutes: number | null; polygon: Point[]; dirty: boolean };
type Drag = { kind: "vertex"; key: string; index: number } | { kind: "move"; key: string; origin: Point; start: Point[] };
type StageImage = { src: string; width: number; height: number };
type Flash = { tone: "good" | "alert"; text: string } | null;

const GYM_KEY = "gymora.zones.gym";
const IMAGE_KEY = (cameraId: string) => `gymora.zones.image.${cameraId}`;
const CATEGORIES = ["Cardio", "Kraft", "Freihantel", "Funktional", "Dehnen"];
const LIMITS = [10, 15, 20, 30, 45, 60];
const ERRORS: Record<string, string> = {
  not_found_or_forbidden: "Keine Berechtigung: Zonen dürfen nur Studio-Inhaber und Gymora-Admins ändern.",
  camera_has_devices: "Die Kamera hat noch Geräte. Lösche zuerst ihre Zonen.",
  zones_not_installed: "Die Datenbank-Migration 0018 fehlt noch in Supabase.",
  invalid_payload: "Bitte Name (mind. 2 Zeichen), Kategorie und eine gültige Zone angeben.",
  camera_gym_mismatch: "Kamera und Studio passen nicht zusammen.",
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Sitzung abgelaufen. Bitte neu anmelden.",
};

const fromDevice = (device: LiveDevice): Zone => ({
  key: device.id, deviceId: device.id, cameraId: deviceCameraId(device) ?? "", name: device.name, category: device.category,
  maxMinutes: device.max_minutes ?? null, polygon: Array.isArray(device.zone_polygon) ? device.zone_polygon : [], dirty: false,
});

async function send(body: Record<string, unknown>) {
  const response = await fetch("/api/live-floor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(ERRORS[result.error] ?? "Speichern fehlgeschlagen. Bitte erneut versuchen.");
  return result;
}

/** Camera image, downscaled and kept only in this browser (localStorage), never uploaded. */
function readImage(file: File): Promise<StageImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1280 / img.naturalWidth);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve({ src: canvas.toDataURL("image/jpeg", 0.82), width: canvas.width, height: canvas.height });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Bild konnte nicht gelesen werden.")); };
    img.src = url;
  });
}

export function ZoneEditor({ audience }: { audience: "admin" | "gym" }) {
  const presenting = usePresentation();
  const { data, error, reload } = useLiveFloor({ presenting, manage: true, intervalMs: presenting ? 0 : 20_000 });
  const now = useNow(15_000);
  const [gymId, setGymId] = useState("");
  const [cameraId, setCameraId] = useState("");
  const [zones, setZones] = useState<Zone[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [draft, setDraft] = useState<Point[]>([]);
  const [hover, setHover] = useState<Point | null>(null);
  const [rect, setRect] = useState<{ start: Point; current: Point } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [images, setImages] = useState<Record<string, StageImage>>({});
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [newCamera, setNewCamera] = useState<string | null>(null);
  const [cameraName, setCameraName] = useState("");
  const [signOpen, setSignOpen] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const lastCategory = useRef("Cardio");

  // Merge server state into the editable copy: unsaved edits and new zones stay.
  useEffect(() => {
    if (!data) return;
    setZones(current => {
      const dirty = new Map(current.filter(zone => zone.dirty && zone.deviceId).map(zone => [zone.deviceId, zone]));
      return [...data.devices.map(device => dirty.get(device.id) ?? fromDevice(device)), ...current.filter(zone => !zone.deviceId)];
    });
  }, [data]);

  const devicesById = useMemo(() => new Map((data?.devices ?? []).map(device => [device.id, device])), [data]);
  const editableGyms = useMemo(() => {
    if (!data) return [];
    if (data.manage?.admin) return data.gyms;
    const own = new Set((data.manage?.gyms ?? []).map(staff => staff.gym_id));
    return data.gyms.filter(gym => own.has(gym.id));
  }, [data]);
  const activeGym = editableGyms.find(gym => gym.id === gymId) ?? editableGyms[0];
  const canEdit = Boolean(presenting || data?.manage?.admin || data?.manage?.gyms.some(staff => staff.gym_id === activeGym?.id && staff.role === "gym_owner"));
  const gymCameras = useMemo(() => (data?.cameras ?? []).filter(camera => camera.gym_id === activeGym?.id), [data, activeGym]);
  const activeCamera: LiveCamera | undefined = gymCameras.find(camera => camera.id === cameraId) ?? gymCameras[0];
  const cameraZones = useMemo(() => zones.filter(zone => zone.cameraId === activeCamera?.id), [zones, activeCamera]);
  const selectedZone = cameraZones.find(zone => zone.key === selected) ?? null;
  const image = activeCamera ? images[activeCamera.id] : undefined;
  const dirtyCount = cameraZones.filter(zone => zone.dirty).length;
  const anyDirty = zones.some(zone => zone.dirty);

  useEffect(() => { try { setGymId(window.localStorage.getItem(GYM_KEY) ?? ""); } catch { /* storage blocked */ } }, []);
  useEffect(() => {
    if (!activeCamera || images[activeCamera.id]) return;
    try {
      const stored = window.localStorage.getItem(IMAGE_KEY(activeCamera.id));
      if (stored) setImages(current => ({ ...current, [activeCamera.id]: JSON.parse(stored) }));
    } catch { /* no stored image */ }
  }, [activeCamera, images]);
  useEffect(() => { setCameraName(activeCamera?.name ?? ""); }, [activeCamera?.id, activeCamera?.name]);
  useEffect(() => {
    if (!anyDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);
  useEffect(() => { if (!flash) return; const timer = window.setTimeout(() => setFlash(null), 4200); return () => window.clearTimeout(timer); }, [flash]);
  useEffect(() => { if (selectedZone && !selectedZone.name) nameInput.current?.focus(); }, [selectedZone?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateZone = useCallback((key: string, patch: Partial<Zone>) => {
    setZones(current => current.map(zone => zone.key === key ? { ...zone, ...patch, dirty: true } : zone));
  }, []);

  function chooseGym(id: string) {
    setGymId(id); setCameraId(""); setSelected(null); setDraft([]);
    try { window.localStorage.setItem(GYM_KEY, id); } catch { /* storage blocked */ }
  }
  function chooseCamera(id: string) { setCameraId(id); setSelected(null); setDraft([]); setConfirm(null); }
  function chooseTool(next: Tool) { setTool(next); setDraft([]); setRect(null); if (next !== "select") setSelected(null); }

  function addZone(polygon: Point[]) {
    if (!activeCamera) return;
    const category = lastCategory.current;
    const zone: Zone = { key: `new-${Date.now()}`, deviceId: null, cameraId: activeCamera.id, name: "", category, maxMinutes: suggestedMaxMinutes(category), polygon, dirty: true };
    setZones(current => [...current, zone]);
    setSelected(zone.key); setDraft([]); setTool("select");
  }

  const pointAt = (event: { clientX: number; clientY: number }): Point => {
    const box = stage.current!.getBoundingClientRect();
    return roundPoint([(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]);
  };
  const nearFirst = (event: { clientX: number; clientY: number }) => {
    if (draft.length < 3 || !stage.current) return false;
    const box = stage.current.getBoundingClientRect();
    return Math.hypot(event.clientX - (box.left + draft[0][0] * box.width), event.clientY - (box.top + draft[0][1] * box.height)) < 14;
  };

  function onStageDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!canEdit || event.button !== 0) { if (tool === "select") setSelected(null); return; }
    const point = pointAt(event);
    if (tool === "rect") { stage.current?.setPointerCapture(event.pointerId); setRect({ start: point, current: point }); return; }
    if (tool === "poly") {
      if (nearFirst(event)) { finishPolygon(); return; }
      if (draft.length < 30) setDraft(current => [...current, point]);
      return;
    }
    setSelected(null); setConfirm(null);
  }
  function onStageMove(event: React.PointerEvent<HTMLDivElement>) {
    if (rect) { setRect({ ...rect, current: pointAt(event) }); return; }
    if (tool === "poly" && draft.length) setHover(pointAt(event));
    if (!drag) return;
    const point = pointAt(event);
    if (drag.kind === "vertex") {
      setZones(current => current.map(zone => zone.key === drag.key ? { ...zone, dirty: true, polygon: zone.polygon.map((p, i) => i === drag.index ? point : p) } : zone));
    } else {
      updateZone(drag.key, { polygon: translateZone(drag.start, point[0] - drag.origin[0], point[1] - drag.origin[1]) });
    }
  }
  function onStageUp() {
    if (rect) {
      const polygon = rectPolygon(rect.start, rect.current);
      setRect(null);
      if (isValidZone(polygon)) addZone(polygon);
    }
    setDrag(null);
  }
  function finishPolygon() {
    if (isValidZone(draft)) addZone(draft);
    else setFlash({ tone: "alert", text: "Die Zone ist zu klein. Mindestens drei Punkte um die Standfläche des Geräts setzen." });
    setHover(null);
  }
  function startVertex(event: React.PointerEvent, key: string, index: number) {
    event.stopPropagation();
    if (!canEdit) return;
    stage.current?.setPointerCapture(event.pointerId);
    setDrag({ kind: "vertex", key, index });
  }
  function startMove(event: React.PointerEvent, zone: Zone) {
    if (tool !== "select") return;
    event.stopPropagation();
    setSelected(zone.key); setConfirm(null);
    if (!canEdit) return;
    stage.current?.setPointerCapture(event.pointerId);
    setDrag({ kind: "move", key: zone.key, origin: pointAt(event), start: zone.polygon });
  }
  function startMidpoint(event: React.PointerEvent, zone: Zone, index: number) {
    event.stopPropagation();
    if (!canEdit || zone.polygon.length >= 30) return;
    updateZone(zone.key, { polygon: insertMidpoint(zone.polygon, index) });
    stage.current?.setPointerCapture(event.pointerId);
    setDrag({ kind: "vertex", key: zone.key, index: index + 1 });
  }
  function removeVertex(zone: Zone, index: number) {
    if (!canEdit || zone.polygon.length <= 3) return;
    updateZone(zone.key, { polygon: zone.polygon.filter((_, i) => i !== index) });
  }

  // Keyboard: Enter closes a polygon, Backspace removes its last point, Escape cancels.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key === "Escape") { setDraft([]); setRect(null); setSelected(null); setHover(null); }
      if (tool === "poly" && event.key === "Enter" && draft.length >= 3) { event.preventDefault(); finishPolygon(); }
      if (tool === "poly" && event.key === "Backspace" && draft.length) { event.preventDefault(); setDraft(current => current.slice(0, -1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // re-bound each render on purpose: reads the current draft

  async function saveZones(targets: Zone[]) {
    const invalid = targets.find(zone => zone.name.trim().length < 2 || zone.category.trim().length < 2 || !isValidZone(zone.polygon));
    if (invalid) { setSelected(invalid.key); setFlash({ tone: "alert", text: `„${invalid.name || "Neues Gerät"}“: bitte Name, Kategorie und eine gültige Zone angeben.` }); return; }
    if (!activeGym) return;
    setSaving(true);
    try {
      for (const zone of targets) {
        const fields = { name: zone.name.trim(), category: zone.category.trim(), zone_polygon: zone.polygon, max_minutes: zone.maxMinutes };
        let deviceId = zone.deviceId;
        if (!presenting) {
          const result = zone.deviceId
            ? await send({ action: "update_device", device_id: zone.deviceId, ...fields })
            : await send({ action: "create_device", gym_id: activeGym.id, camera_id: zone.cameraId, ...fields });
          deviceId = result.device.id;
        } else deviceId = deviceId ?? `demo-${zone.key}`;
        setZones(current => current.map(item => item.key === zone.key ? { ...item, ...fields, deviceId, key: deviceId!, polygon: zone.polygon, dirty: false } : item));
        if (selected === zone.key) setSelected(deviceId);
      }
      setFlash({ tone: "good", text: presenting ? "Zonen gespeichert (Präsentation: nicht übertragen)" : `Zonen gespeichert · ${targets.length === 1 ? "1 Gerät" : `${targets.length} Geräte`}` });
      if (!presenting) await reload();
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Speichern fehlgeschlagen." });
    } finally { setSaving(false); }
  }
  function discard(zone: Zone) {
    const device = zone.deviceId ? devicesById.get(zone.deviceId) : undefined;
    setZones(current => device ? current.map(item => item.key === zone.key ? fromDevice(device) : item) : current.filter(item => item.key !== zone.key));
    if (!device) setSelected(null);
  }
  async function deleteZone(zone: Zone) {
    setConfirm(null);
    if (!zone.deviceId) { discard(zone); return; }
    setSaving(true);
    try {
      if (!presenting) await send({ action: "delete_device", device_id: zone.deviceId });
      setZones(current => current.filter(item => item.key !== zone.key));
      setSelected(null);
      setFlash({ tone: "good", text: `„${zone.name}“ gelöscht.` });
      if (!presenting) await reload();
    } catch (failure) { setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Löschen fehlgeschlagen." }); }
    finally { setSaving(false); }
  }
  async function cameraAction(action: "create" | "rename" | "delete") {
    if (!activeGym) return;
    setSaving(true);
    try {
      if (action === "create") {
        const name = (newCamera ?? "").trim();
        const result = presenting ? { camera: { id: `demo-cam-${Date.now()}` } } : await send({ action: "create_camera", gym_id: activeGym.id, name, source_kind: "rtsp" });
        setNewCamera(null);
        if (!presenting) await reload();
        setCameraId(result.camera.id);
        setFlash({ tone: "good", text: presenting ? "Präsentation: Kameras werden nicht angelegt." : `Kamera „${name}“ angelegt. Lade jetzt ein Kamerabild und markiere die Geräte.` });
      } else if (activeCamera && action === "rename") {
        if (!presenting) await send({ action: "update_camera", camera_id: activeCamera.id, name: cameraName.trim() });
        setFlash({ tone: "good", text: "Kamera umbenannt ✓" });
        if (!presenting) await reload();
      } else if (activeCamera) {
        setConfirm(null);
        if (!presenting) await send({ action: "delete_camera", camera_id: activeCamera.id });
        try { window.localStorage.removeItem(IMAGE_KEY(activeCamera.id)); } catch { /* storage blocked */ }
        setCameraId("");
        setFlash({ tone: "good", text: presenting ? "Präsentation: Kamera nicht gelöscht." : `Kamera „${activeCamera.name}“ gelöscht.` });
        if (!presenting) await reload();
      }
    } catch (failure) { setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Aktion fehlgeschlagen." }); }
    finally { setSaving(false); }
  }
  async function loadImage(file: File | undefined) {
    if (!file || !activeCamera) return;
    try {
      const next = await readImage(file);
      setImages(current => ({ ...current, [activeCamera.id]: next }));
      try { window.localStorage.setItem(IMAGE_KEY(activeCamera.id), JSON.stringify(next)); } catch { /* too large for storage: kept for this visit */ }
    } catch (failure) { setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Bild konnte nicht geladen werden." }); }
  }
  function removeImage() {
    if (!activeCamera) return;
    setImages(current => { const next = { ...current }; delete next[activeCamera.id]; return next; });
    try { window.localStorage.removeItem(IMAGE_KEY(activeCamera.id)); } catch { /* storage blocked */ }
  }

  const header = <PageHeader eyebrow="Live Floor · Einrichtung" title="Zonen & Kameras"
    description="Markiere jedes Gerät im Kamerabild. Der Kamera-Worker erkennt danach selbst, welche Geräte genutzt werden: anonym, ohne Bilder zu speichern."
    actions={<>
      {editableGyms.length > 1 && <label className="ui-select"><span className="sr-only">Studio</span><select value={activeGym?.id ?? ""} onChange={event => chooseGym(event.target.value)}>{editableGyms.map(gym => <option key={gym.id} value={gym.id}>{gym.name}{gym.city ? ` · ${gym.city}` : ""}</option>)}</select></label>}
      <button className="ui-btn ui-btn-ghost" type="button" onClick={() => setSignOpen(true)}><FileText size={16} /> Hinweisschild</button>
      <Link className="ui-btn ui-btn-ghost" href={`/${audience}/display`}>Eingangs-Display</Link>
    </>} />;

  if (!data && !error) return <div className="ui-page">{header}<Card><Skeleton rows={6} /></Card></div>;
  if (!data) return <div className="ui-page">{header}<div className="ui-alert"><p>Live-Floor-Daten konnten nicht geladen werden ({error}).</p><button className="ui-btn ui-btn-ghost" onClick={() => void reload()}>Erneut laden</button></div></div>;
  if (!activeGym) return <div className="ui-page">{header}<Card><EmptyState icon={<Camera size={22} />} title="Kein Studio zum Einrichten">Zonen können Studio-Inhaber und Gymora-Admins einrichten. Deinem Konto ist noch kein Studio zugeordnet.</EmptyState></Card></div>;

  const aspect = image ? `${image.width} / ${image.height}` : "16 / 9";
  const preview = rect ? rectPolygon(rect.start, rect.current) : null;
  const colorOf = (zone: Zone) => ZONE_COLORS[Math.max(0, cameraZones.indexOf(zone)) % ZONE_COLORS.length];
  const cameraLive = (camera: LiveCamera) => Boolean(camera.enabled && camera.last_seen_at && now - Date.parse(camera.last_seen_at) < 20_000);
  const savedOnCamera = activeCamera ? (data.devices.filter(device => deviceCameraId(device) === activeCamera.id)) : [];

  return <div className="ui-page zx">
    {header}
    {!canEdit && <p className="ui-note">Nur ansehen: Zonen ändern dürfen Studio-Inhaber und Gymora-Admins.</p>}
    {flash && <div className={`zx-flash is-${flash.tone}`} role="status">{flash.tone === "good" ? <Check size={16} /> : <X size={16} />}{flash.text}</div>}

    <div className="zx-cameras" role="tablist" aria-label="Kameras">
      {gymCameras.map(camera => {
        const count = zones.filter(zone => zone.cameraId === camera.id).length;
        return <button key={camera.id} type="button" role="tab" aria-selected={camera.id === activeCamera?.id} className="zx-camera-tab" onClick={() => chooseCamera(camera.id)}>
          <i className={cameraLive(camera) ? "is-live" : ""} /><Camera size={15} /><b>{camera.name}</b><span>{count} {count === 1 ? "Zone" : "Zonen"}</span>
        </button>;
      })}
      {canEdit && (newCamera === null
        ? <button type="button" className="zx-camera-tab is-add" onClick={() => setNewCamera("")}><Plus size={15} /> Kamera hinzufügen</button>
        : <form className="zx-camera-new" onSubmit={event => { event.preventDefault(); void cameraAction("create"); }}>
          <input autoFocus value={newCamera} onChange={event => setNewCamera(event.target.value)} placeholder="z. B. Kraftbereich hinten" aria-label="Name der neuen Kamera" maxLength={100} />
          <button className="ui-btn ui-btn-primary" disabled={saving || newCamera.trim().length < 2}>Anlegen</button>
          <button className="ui-btn ui-btn-ghost" type="button" onClick={() => setNewCamera(null)}>Abbrechen</button>
        </form>)}
    </div>

    {!activeCamera ? <Card><EmptyState icon={<Camera size={22} />} title="Noch keine Kamera">Lege für jede Kamera eine Quelle an. Danach lädst du ein Standbild und umrandest darauf die Geräte.</EmptyState></Card> :
    <div className="zx-layout">
      <section className="zx-canvas-card">
        <div className="zx-toolbar">
          <Segmented<Tool> label="Werkzeug" value={tool} onChange={chooseTool} options={[
            { value: "select", label: "Auswählen", icon: <MousePointer2 size={15} /> },
            { value: "rect", label: "Rechteck", icon: <RectangleHorizontal size={15} /> },
            { value: "poly", label: "Vieleck", icon: <Pentagon size={15} /> },
          ]} />
          {tool === "poly" && draft.length > 0 && <div className="zx-draft-actions">
            <span>{draft.length} Punkte</span>
            <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setDraft(current => current.slice(0, -1))}><Undo2 size={15} /> Zurück</button>
            <button type="button" className="ui-btn ui-btn-primary" disabled={draft.length < 3} onClick={finishPolygon}><Check size={15} /> Zone schliessen</button>
          </div>}
          <span className="ui-toolbar-spacer" />
          <label className="ui-btn ui-btn-ghost zx-file"><ImagePlus size={16} /> {image ? "Bild ersetzen" : "Kamerabild laden"}<input type="file" accept="image/*" onChange={event => { void loadImage(event.target.files?.[0]); event.target.value = ""; }} /></label>
          {image && <button type="button" className="ui-btn ui-btn-ghost" onClick={removeImage} aria-label="Kamerabild entfernen"><X size={15} /></button>}
        </div>
        <div ref={stage} className={`zx-stage tool-${tool} ${drag ? "is-dragging" : ""}`} style={{ aspectRatio: aspect }}
          onPointerDown={onStageDown} onPointerMove={onStageMove} onPointerUp={onStageUp} onPointerCancel={onStageUp} onPointerLeave={() => setHover(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data URL, never served by Next */}
          {image ? <img src={image.src} alt={`Standbild ${activeCamera.name}`} draggable={false} /> : <div className={`zx-placeholder ${cameraZones.length ? "is-compact" : ""}`}>
            <ImagePlus size={28} />
            <b>Standbild der Kamera laden</b>
            <p>Screenshot aus der Kamera-App, oder auf dem Worker-Rechner:<br /><code>python worker.py --snapshot kamera.jpg</code></p>
            <small>Das Bild bleibt in diesem Browser und wird nicht hochgeladen.</small>
          </div>}
          <svg className="zx-svg" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {cameraZones.map(zone => <polygon key={zone.key} points={zone.polygon.map(point => point.join(",")).join(" ")}
              className={`zx-zone ${zone.key === selected ? "is-selected" : ""} ${zone.dirty ? "is-dirty" : ""}`} style={{ ["--zc" as string]: colorOf(zone) }}
              vectorEffect="non-scaling-stroke" onPointerDown={event => startMove(event, zone)} />)}
            {preview && <polygon className="zx-zone is-preview" points={preview.map(point => point.join(",")).join(" ")} vectorEffect="non-scaling-stroke" />}
            {draft.length > 0 && <polyline className="zx-draft" points={[...draft, ...(hover ? [hover] : [])].map(point => point.join(",")).join(" ")} vectorEffect="non-scaling-stroke" />}
          </svg>
          {cameraZones.map(zone => {
            const [x, y] = centroid(zone.polygon);
            const device = zone.deviceId ? devicesById.get(zone.deviceId) : undefined;
            const light = device ? deviceLight({ ...device, max_minutes: zone.maxMinutes }, now) : null;
            return <span key={`l-${zone.key}`} className={`zx-label ${zone.key === selected ? "is-selected" : ""}`} style={{ left: `${x * 100}%`, top: `${y * 100}%`, ["--zc" as string]: colorOf(zone) }}>
              {light && <i className={`zx-light light-${light.light}`} title={light.label} />}
              {zone.name || "Neues Gerät"}{zone.dirty && <em> · ungespeichert</em>}
            </span>;
          })}
          {draft.map((point, index) => <span key={`d-${index}`} className={`zx-handle is-draft ${index === 0 && draft.length >= 3 ? "is-first" : ""}`} style={{ left: `${point[0] * 100}%`, top: `${point[1] * 100}%` }} />)}
          {selectedZone && canEdit && tool === "select" && <>
            {selectedZone.polygon.map((point, index) => {
              const next = selectedZone.polygon[(index + 1) % selectedZone.polygon.length];
              return <span key={`m-${index}`} className="zx-midpoint" style={{ left: `${(point[0] + next[0]) * 50}%`, top: `${(point[1] + next[1]) * 50}%` }}
                onPointerDown={event => startMidpoint(event, selectedZone, index)} title="Ziehen fügt einen Punkt ein" />;
            })}
            {selectedZone.polygon.map((point, index) => <button key={`v-${index}`} type="button" className="zx-handle" style={{ left: `${point[0] * 100}%`, top: `${point[1] * 100}%`, ["--zc" as string]: colorOf(selectedZone) }}
              aria-label={`Eckpunkt ${index + 1} verschieben`} onPointerDown={event => startVertex(event, selectedZone.key, index)} onDoubleClick={() => removeVertex(selectedZone, index)} />)}
          </>}
        </div>
        <p className="zx-hint">
          {tool === "rect" ? "Ziehe ein Rechteck über die Standfläche des Geräts." : tool === "poly" ? "Klicke Punkt für Punkt um das Gerät. Ein Klick auf den ersten Punkt oder Enter schliesst die Zone." : canEdit ? "Zone anklicken zum Bearbeiten · Eckpunkte ziehen · Doppelklick auf einen Eckpunkt entfernt ihn · Kanten-Mitte ziehen fügt einen Punkt ein." : "Zone anklicken für Details."}
          {" "}Gezählt wird, wo die Füsse einer Person stehen: markiere die Bodenfläche, auf der man beim Training steht oder sitzt. Sind die Füsse unten abgeschnitten, ziehe die Zone bis an den Bildrand.
        </p>
      </section>

      <aside className="zx-side">
        {selectedZone ? <Card title={selectedZone.deviceId ? "Gerät bearbeiten" : "Neues Gerät"} action={selectedZone.dirty ? <Badge tone="warn">Ungespeichert</Badge> : <Badge tone="good">Gespeichert</Badge>}>
          <form className="zx-form" onSubmit={event => { event.preventDefault(); void saveZones([selectedZone]); }}>
            <label>Name<input ref={nameInput} value={selectedZone.name} disabled={!canEdit} maxLength={100} placeholder="z. B. Laufband 3" onChange={event => updateZone(selectedZone.key, { name: event.target.value })} /></label>
            <label>Kategorie<input value={selectedZone.category} disabled={!canEdit} list="zx-categories" maxLength={40} onChange={event => { lastCategory.current = event.target.value; updateZone(selectedZone.key, { category: event.target.value }); }} /></label>
            <datalist id="zx-categories">{CATEGORIES.map(category => <option key={category} value={category} />)}</datalist>
            <fieldset disabled={!canEdit}>
              <legend>Höchstdauer · danach gelb „Sollte bald frei werden“</legend>
              <div className="zx-limits">
                <button type="button" aria-pressed={selectedZone.maxMinutes === null} onClick={() => updateZone(selectedZone.key, { maxMinutes: null })}>Ohne</button>
                {LIMITS.map(limit => <button key={limit} type="button" aria-pressed={selectedZone.maxMinutes === limit} onClick={() => updateZone(selectedZone.key, { maxMinutes: limit })}>{limit}</button>)}
                <label className="zx-limit-custom"><input type="number" min={1} max={240} value={selectedZone.maxMinutes ?? ""} placeholder="Min." aria-label="Höchstdauer in Minuten"
                  onChange={event => { const value = Number.parseInt(event.target.value, 10); updateZone(selectedZone.key, { maxMinutes: Number.isFinite(value) ? Math.min(240, Math.max(1, value)) : null }); }} /> Min.</label>
              </div>
              {(() => { const tip = suggestedMaxMinutes(selectedZone.category); return tip && tip !== selectedZone.maxMinutes ? <button type="button" className="ui-link zx-tip" onClick={() => updateZone(selectedZone.key, { maxMinutes: tip })}>Vorschlag für {selectedZone.category}: {tip} Min. übernehmen</button> : null; })()}
            </fieldset>
            <p className="ui-muted">{selectedZone.polygon.length} Eckpunkte · {(polygonArea(selectedZone.polygon) * 100).toFixed(1)} % des Bildes</p>
            {(() => { const device = selectedZone.deviceId ? devicesById.get(selectedZone.deviceId) : undefined; if (!device) return null; const light = deviceLight({ ...device, max_minutes: selectedZone.maxMinutes }, now);
              return <p className="zx-live"><i className={`zx-light light-${light.light}`} /> Jetzt: <b>{light.label}</b>{light.minutes !== null && ` · ${formatSince(light.minutes)}`}</p>; })()}
            {canEdit && <div className="zx-form-actions">
              <button className="ui-btn ui-btn-primary" disabled={saving || !selectedZone.dirty}><Save size={15} /> Speichern</button>
              {selectedZone.dirty && <button type="button" className="ui-btn ui-btn-ghost" onClick={() => discard(selectedZone)}>Verwerfen</button>}
              <span className="ui-toolbar-spacer" />
              {confirm === selectedZone.key
                ? <span className="zx-confirm">Wirklich löschen? Die Nutzungsstatistik des Geräts geht verloren. <button type="button" className="ui-btn ui-btn-danger" onClick={() => void deleteZone(selectedZone)}>Löschen</button><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setConfirm(null)}>Nein</button></span>
                : <button type="button" className="ui-btn ui-btn-danger" aria-label="Gerät löschen" onClick={() => setConfirm(selectedZone.key)}><Trash2 size={15} /></button>}
            </div>}
          </form>
        </Card> : <>
          <Card title={`Geräte auf ${activeCamera.name}`} action={dirtyCount > 0 && canEdit ? <button className="ui-btn ui-btn-primary" disabled={saving} onClick={() => void saveZones(cameraZones.filter(zone => zone.dirty))}><Save size={15} /> Alle speichern ({dirtyCount})</button> : null}>
            {cameraZones.length === 0 ? <p className="ui-muted">Noch keine Geräte. Wähle „Rechteck“ oder „Vieleck“ und umrande das erste Gerät im Bild.</p> :
              <ul className="zx-zone-list">{cameraZones.map(zone => {
                const device = zone.deviceId ? devicesById.get(zone.deviceId) : undefined;
                const light = device ? deviceLight({ ...device, max_minutes: zone.maxMinutes }, now) : null;
                return <li key={zone.key}><button type="button" onClick={() => { setTool("select"); setSelected(zone.key); }}>
                  <i className="zx-swatch" style={{ background: colorOf(zone) }} />
                  <span><b>{zone.name || "Neues Gerät"}</b><small>{zone.category} · {zone.maxMinutes ? `max. ${zone.maxMinutes} Min.` : "ohne Höchstdauer"}{!isValidZone(zone.polygon) ? " · Zone fehlt" : ""}</small></span>
                  {zone.dirty ? <Badge tone="warn" dot={false}>neu/geändert</Badge> : light && <i className={`zx-light light-${light.light}`} title={light.label} />}
                </button></li>;
              })}</ul>}
          </Card>
          <Card title="Kamera">
            <div className="zx-camera-meta"><Badge tone={cameraLive(activeCamera) ? "good" : "neutral"}>{cameraLive(activeCamera) ? "Worker sendet" : "Kein Signal"}</Badge><span className="ui-mono">{activeCamera.id.slice(0, 8)}…</span></div>
            {canEdit && <form className="zx-inline" onSubmit={event => { event.preventDefault(); void cameraAction("rename"); }}>
              <input value={cameraName} onChange={event => setCameraName(event.target.value)} aria-label="Kameraname" maxLength={100} />
              <button className="ui-btn ui-btn-ghost" disabled={saving || cameraName.trim().length < 2 || cameraName.trim() === activeCamera.name}>Umbenennen</button>
            </form>}
            <button type="button" className="ui-btn ui-btn-ghost zx-wide" disabled={!savedOnCamera.some(device => isValidZone(device.zone_polygon))} onClick={() => downloadWorkerConfig(activeCamera.id, savedOnCamera)}>
              <Download size={15} /> Worker-Konfiguration ({savedOnCamera.filter(device => isValidZone(device.zone_polygon)).length} Zonen)
            </button>
            <p className="ui-muted">Datei auf den Worker-Rechner kopieren und mit <code>--zones</code> starten. Nach jeder Zonenänderung neu laden.</p>
            {canEdit && (confirm === `camera-${activeCamera.id}`
              ? <p className="zx-confirm">Kamera „{activeCamera.name}“ löschen? <button type="button" className="ui-btn ui-btn-danger" onClick={() => void cameraAction("delete")}>Löschen</button><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setConfirm(null)}>Nein</button></p>
              : <button type="button" className="ui-btn ui-btn-danger zx-wide" disabled={saving || savedOnCamera.length > 0} title={savedOnCamera.length ? "Zuerst die Geräte dieser Kamera löschen" : undefined} onClick={() => setConfirm(`camera-${activeCamera.id}`)}><Trash2 size={15} /> Kamera löschen</button>)}
          </Card>
          <Card title="So geht’s">
            <ol className="zx-steps">
              <li><b>Standbild laden.</b> Ein Foto aus Sicht der Kamera, bei normalem Licht.</li>
              <li><b>Geräte umranden.</b> Die Bodenfläche, auf der man beim Training steht oder sitzt.</li>
              <li><b>Name und Höchstdauer.</b> Ab dann zeigt die Ampel gelb: „Sollte bald frei werden“.</li>
              <li><b>Worker-Konfiguration laden</b> und den Worker neu starten.</li>
              <li><b>Hinweisschild aufhängen</b>, gut sichtbar am Eingang.</li>
            </ol>
          </Card>
        </>}
      </aside>
    </div>}
    {canEdit && !presenting && <WorkerKeysCard gymId={activeGym.id} gymName={activeGym.name} />}
    <Drawer open={signOpen} onClose={() => setSignOpen(false)} title="Hinweisschild Kamera" subtitle="Vorlage zum Ausdrucken · vor dem Aushang rechtlich prüfen lassen" wide>
      <PrivacySign gymName={activeGym.name} city={activeGym.city ?? ""} />
    </Drawer>
  </div>;
}
