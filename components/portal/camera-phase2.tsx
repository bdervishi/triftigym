"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, ImagePlus, Minus, PenLine, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/portal/ui";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { formatDate, formatDateTime } from "@/lib/portal/format";
import {
  BILLING_INFO, CHECK_LABELS, ERROR_TEXT, MAX_PHOTOS, checksPassed, demoPhotos,
  type Acceptance, type AcceptanceCheck, type BillingStatus, type CameraAlert, type CameraOrder, type OrderPhoto,
} from "@/lib/camera/orders";

const MAX_EDGE = 1600;

/** Downscales a picture in the browser (JPEG, longest edge 1600 px) before it is uploaded. */
export function downscalePhoto(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("photo_upload_failed"))), "image/jpeg", 0.82);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("photo_upload_failed")); };
    img.src = url;
  });
}

async function photoCall(body: Record<string, unknown>) {
  const response = await fetch("/api/camera-orders/photos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(ERROR_TEXT[result.error] ?? ERROR_TEXT.photo_upload_failed);
  return result;
}

/** Uploads pictures to an order: signed upload URL from the API, file straight to Supabase Storage, then registered. */
export async function uploadOrderPhotos(orderId: string, files: File[]) {
  const supabase = createBrowserSupabaseClient();
  let done = 0;
  for (const file of files) {
    const blob = await downscalePhoto(file);
    const { path, token, bucket } = await photoCall({ action: "upload_url", order_id: orderId, content_type: "image/jpeg" });
    const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" });
    if (error) throw new Error(ERROR_TEXT.photo_upload_failed);
    await photoCall({ action: "register", order_id: orderId, path });
    done += 1;
  }
  return done;
}

/** Picker for pictures that are not uploaded yet (request form). */
export function PhotoPicker({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map(file => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [files]);
  return <div className="cp-photos">
    <div className="cp-photo-grid">
      {previews.map((url, index) => <figure key={url}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`Foto ${index + 1}`} />
        <button type="button" className="cp-photo-remove" aria-label={`Foto ${index + 1} entfernen`} onClick={() => onChange(files.filter((_, position) => position !== index))}><X size={14} /></button>
      </figure>)}
      {files.length < MAX_PHOTOS && <button type="button" className="cp-photo-add" onClick={() => input.current?.click()}><ImagePlus size={20} /><span>Foto hinzufügen</span></button>}
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => {
      const chosen = Array.from(event.target.files ?? []).filter(file => file.type.startsWith("image/"));
      onChange([...files, ...chosen].slice(0, MAX_PHOTOS));
      event.target.value = "";
    }} />
    <small className="cp-muted">Bis {MAX_PHOTOS} Fotos von Fläche, Decke und Netzwerkschrank. Keine Personen fotografieren. Die Fotos werden verkleinert und nach der Inbetriebnahme gelöscht.</small>
  </div>;
}

/** Photos of an order with signed links; upload and delete where the API allows it. */
export function OrderPhotos({ orderId, presenting, allowUpload = true, title = "Fotos der Fläche" }: { orderId: string; presenting: boolean; allowUpload?: boolean; title?: string }) {
  const [photos, setPhotos] = useState<OrderPhoto[] | null>(null);
  const [editable, setEditable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    if (presenting || orderId.startsWith("demo-")) { setPhotos(demoPhotos(orderId)); setEditable(false); return; }
    try {
      const response = await fetch(`/api/camera-orders/photos?order_id=${encodeURIComponent(orderId)}`, { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(ERROR_TEXT[body.error] ?? "Fotos konnten nicht geladen werden.");
      setPhotos(body.photos ?? []);
      setEditable(Boolean(body.editable));
    } catch (failure) {
      setPhotos([]);
      setMessage(failure instanceof Error ? failure.message : "Fotos konnten nicht geladen werden.");
    }
  }, [orderId, presenting]);
  useEffect(() => { void load(); }, [load]);

  async function add(files: File[]) {
    if (!files.length || !photos) return;
    const room = MAX_PHOTOS - photos.length;
    setBusy(true); setMessage("");
    try {
      await uploadOrderPhotos(orderId, files.slice(0, room));
      if (files.length > room) setMessage(ERROR_TEXT.photo_limit);
    } catch (failure) {
      setMessage(failure instanceof Error ? failure.message : ERROR_TEXT.photo_upload_failed);
    } finally { setBusy(false); await load(); }
  }
  async function remove(photo: OrderPhoto) {
    if (!window.confirm("Foto löschen?")) return;
    setBusy(true); setMessage("");
    try { await photoCall({ action: "delete", photo_id: photo.id }); } catch (failure) { setMessage(failure instanceof Error ? failure.message : "Löschen fehlgeschlagen."); }
    finally { setBusy(false); await load(); }
  }

  if (!photos) return null;
  const canAdd = allowUpload && editable && photos.length < MAX_PHOTOS;
  if (!photos.length && !canAdd) return null;
  return <div className="cp-photos">
    <p className="cp-photos-title"><Camera size={15} />{title} <span className="cp-muted">({photos.length}/{MAX_PHOTOS})</span></p>
    <div className="cp-photo-grid">
      {photos.map((photo, index) => <figure key={photo.id}>
        {photo.url ? <a href={photo.url} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt={`Foto ${index + 1}`} loading="lazy" />
        </a> : <span className="cp-photo-missing">Foto nicht verfügbar</span>}
        {editable && <button type="button" className="cp-photo-remove" aria-label={`Foto ${index + 1} löschen`} disabled={busy} onClick={() => remove(photo)}><Trash2 size={13} /></button>}
      </figure>)}
      {canAdd && <button type="button" className="cp-photo-add" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={20} /><span>{busy ? "Lädt hoch…" : "Foto hinzufügen"}</span></button>}
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => { void add(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
    {message && <p className="cp-photo-message" role="status">{message}</p>}
  </div>;
}

export function BillingBadge({ status }: { status?: BillingStatus }) {
  if (!status) return null;
  const info = BILLING_INFO[status] ?? BILLING_INFO.none;
  return <Badge tone={info.tone}>{info.label}</Badge>;
}

/** Open offline alerts of the cameras; recently resolved ones are listed for admins. */
export function AlertBanner({ alerts, showGym = false }: { alerts: CameraAlert[]; showGym?: boolean }) {
  const open = alerts.filter(alert => !alert.resolved_at);
  if (!open.length) return null;
  return <div className="cp-alert" role="alert">
    <AlertTriangle size={18} />
    <div>
      <b>{open.length === 1 ? "Eine Kamera meldet sich nicht" : `${open.length} Kameras melden sich nicht`}</b>
      <ul>{open.map(alert => <li key={alert.id}>{alert.camera_name}{showGym && alert.gym_name ? ` · ${alert.gym_name}` : ""} <span className="cp-muted">seit {formatDateTime(alert.started_at)}{alert.email_sent ? " · E-Mail gesendet" : ""}</span></li>)}</ul>
      <small>Bitte Strom und Netzwerk von Kamera und Mini-PC prüfen. Die Meldung verschwindet, sobald die Kamera wieder sendet.</small>
    </div>
  </div>;
}

/** Read-only protocol: checks per camera, notes, signature. */
export function AcceptanceTable({ acceptance, displayWanted }: { acceptance: Acceptance; displayWanted: boolean }) {
  const columns = CHECK_LABELS.filter(column => column.key !== "display_ok" || displayWanted || acceptance.checks.some(check => check.display_ok != null));
  return <div className="cp-acceptance">
    <div className="ui-table-wrap"><table className="ui-table cp-checks">
      <thead><tr><th>Kamera</th>{columns.map(column => <th key={column.key}>{column.label}</th>)}</tr></thead>
      <tbody>{acceptance.checks.map((check, index) => <tr key={`${check.camera}-${index}`}><td><b>{check.camera}</b></td>{columns.map(column => {
        const value = check[column.key];
        return <td key={column.key} className={value === true ? "is-ok" : value === false ? "is-open" : "is-na"}>{value === true ? <Check size={16} aria-label="erfüllt" /> : value === false ? <X size={16} aria-label="offen" /> : <Minus size={16} aria-label="entfällt" />}</td>;
      })}</tr>)}</tbody>
    </table></div>
    {acceptance.notes && <p className="cp-acceptance-notes">{acceptance.notes}</p>}
    <p className="cp-muted">Vorbereitet am {formatDate(acceptance.prepared_at)}{acceptance.signed_at ? ` · unterschrieben von ${acceptance.signed_name} am ${formatDate(acceptance.signed_at)}` : ""}</p>
  </div>;
}

/** Studio side: protocol and signature by the owner (all checks must pass). */
export function AcceptanceSign({ order, acceptance, canSign, busy, onSign }: { order: CameraOrder; acceptance: Acceptance | null; canSign: boolean; busy: boolean; onSign: (name: string) => void }) {
  const [name, setName] = useState("");
  if (!acceptance) return order.status === "installed" ? <p className="cp-muted">Das Abnahmeprotokoll wird nach dem Testtag hier bereitgestellt.</p> : null;
  const passed = checksPassed(acceptance, order.display_wanted);
  return <div className="cp-sign">
    <p className="cp-sign-title"><PenLine size={15} />Abnahmeprotokoll</p>
    <AcceptanceTable acceptance={acceptance} displayWanted={order.display_wanted} />
    {!acceptance.signed_at && order.status === "installed" && (passed ? canSign ? <form className="cp-sign-form" onSubmit={event => { event.preventDefault(); if (name.trim().length >= 2) onSign(name.trim()); }}>
      <label>Name für die Unterschrift<input value={name} maxLength={120} onChange={event => setName(event.target.value)} autoComplete="name" placeholder="Vor- und Nachname" /></label>
      <button className="ui-btn ui-btn-primary" disabled={busy || name.trim().length < 2}><Check size={16} />Abnahme bestätigen und live gehen</button>
      <small className="cp-muted">Mit der Unterschrift bestätigst du, dass alle Punkte geprüft sind. Es werden keine Kamerabilder gespeichert.</small>
    </form> : <p className="cp-muted">Alle Punkte sind erfüllt. Unterschreiben kann der Studio-Inhaber.</p>
      : <p className="cp-flash tone-alert">Noch nicht alle Punkte erfüllt. Gymora und der Installateur melden sich, sobald alles passt.</p>)}
  </div>;
}

const emptyCheck = (camera = ""): AcceptanceCheck => ({ camera, stream_stable: false, zones_visible: false, no_taboo_zones: false, worker_online: false, display_ok: null });

/** Admin and installer: fill in the protocol per camera. */
export function AcceptanceEditor({ order, acceptance, cameras, busy, onSave }: { order: CameraOrder; acceptance: Acceptance | null; cameras: number; busy: boolean; onSave: (checks: AcceptanceCheck[], notes: string) => void }) {
  const initial = () => acceptance?.checks.length ? acceptance.checks : Array.from({ length: Math.max(1, cameras) }, (_, index) => ({ ...emptyCheck(`Kamera ${index + 1}`), display_ok: order.display_wanted ? false : null }));
  const [checks, setChecks] = useState<AcceptanceCheck[]>(initial);
  const [notes, setNotes] = useState(acceptance?.notes ?? "");
  useEffect(() => { setChecks(initial()); setNotes(acceptance?.notes ?? ""); }, [acceptance, order.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (acceptance?.signed_at) return <AcceptanceTable acceptance={acceptance} displayWanted={order.display_wanted} />;
  if (order.status !== "installed") return <p className="cp-muted">Das Protokoll lässt sich ausfüllen, sobald der Auftrag auf „Installiert“ steht.</p>;
  const update = (index: number, patch: Partial<AcceptanceCheck>) => setChecks(checks.map((check, position) => position === index ? { ...check, ...patch } : check));
  const valid = checks.length > 0 && checks.every(check => check.camera.trim().length > 0);
  return <div className="cp-protocol">
    <div className="ui-table-wrap"><table className="ui-table cp-checks is-edit">
      <thead><tr><th>Kamera</th>{CHECK_LABELS.map(column => <th key={column.key}>{column.label}</th>)}<th aria-label="Entfernen" /></tr></thead>
      <tbody>{checks.map((check, index) => <tr key={index}>
        <td><input value={check.camera} maxLength={80} aria-label={`Name Kamera ${index + 1}`} onChange={event => update(index, { camera: event.target.value })} /></td>
        {CHECK_LABELS.map(column => <td key={column.key}>{column.key === "display_ok" && !order.display_wanted
          ? <select aria-label={`${column.label} ${check.camera}`} value={check.display_ok == null ? "" : String(check.display_ok)} onChange={event => update(index, { display_ok: event.target.value === "" ? null : event.target.value === "true" })}><option value="">entfällt</option><option value="true">ja</option><option value="false">nein</option></select>
          : <input type="checkbox" aria-label={`${column.label} ${check.camera}`} checked={check[column.key] === true} onChange={event => update(index, { [column.key]: event.target.checked })} />}</td>)}
        <td><button type="button" className="ui-icon-button" aria-label={`${check.camera} entfernen`} disabled={checks.length <= 1} onClick={() => setChecks(checks.filter((_, position) => position !== index))}><Trash2 size={15} /></button></td>
      </tr>)}</tbody>
    </table></div>
    <div className="cp-protocol-actions">
      <button type="button" className="pc-link" disabled={checks.length >= 50} onClick={() => setChecks([...checks, { ...emptyCheck(`Kamera ${checks.length + 1}`), display_ok: order.display_wanted ? false : null }])}><Plus size={14} />Kamera hinzufügen</button>
    </div>
    <label className="cp-protocol-notes">Bemerkungen<textarea rows={2} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="z. B. Zone Freihantel leicht verdeckt, Kamera nachjustiert" /></label>
    <div className="zx-form-actions">
      <button type="button" className="ui-btn ui-btn-primary" disabled={busy || !valid} onClick={() => onSave(checks.map(check => ({ ...check, camera: check.camera.trim() })), notes)}><Check size={16} />Protokoll speichern</button>
      <small className="cp-muted">{checksPassed({ checks }, order.display_wanted) ? "Alle Punkte erfüllt: der Inhaber kann unterschreiben." : "Offene Punkte: der Inhaber kann noch nicht unterschreiben."}</small>
    </div>
  </div>;
}
