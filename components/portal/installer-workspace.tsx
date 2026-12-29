"use client";

import { errorText } from "@/lib/error-text";
import { useState } from "react";
import { CalendarClock, Check, ClipboardCheck, Database, HardHat, MapPin, Phone } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Badge, Card, EmptyState, PageHeader, Skeleton } from "@/components/portal/ui";
import { CameraRow, CockpitCard, CockpitHead, OneThing } from "@/components/portal/cockpit";
import { checkDone, countdown, nextJob } from "@/lib/portal/cockpit";
import { sendCameraAction, useCameraData } from "@/components/portal/use-camera-data";
import { AcceptanceEditor, OrderPhotos } from "@/components/portal/camera-phase2";
import { formatDate } from "@/lib/portal/format";
import { STATUS_INFO, isOpen, type Acceptance, type CameraData, type CameraOrder } from "@/lib/camera/orders";

type Flash = { tone: "good" | "alert"; text: string } | null;
const yesNo = (value: boolean) => value ? "ja" : "nein";
const WAITING: Partial<Record<CameraOrder["status"], string>> = {
  requested: "Gymora erstellt das Angebot. Begehung und Montage folgen, sobald das Studio angenommen hat.",
  quoted: "Das Angebot liegt beim Studio. Begehung und Montage folgen, sobald es angenommen ist.",
  installed: "Montage gemeldet. Bitte das Abnahmeprotokoll unten ausfüllen; danach unterschreibt der Studio-Inhaber.",
};

/** Installer area: the orders assigned to the installer's company, with site data, photos, progress and protocol. */
export function InstallerWorkspace() {
  const presenting = usePresentation();
  const { data, error, reload } = useCameraData(presenting);
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState(false);

  const header = <PageHeader eyebrow="Installateur" title="Meine Aufträge"
    description="Kamera-Pakete, die Gymora deiner Firma zugewiesen hat: Adresse, Ansprechperson, Termine und Fotos der Fläche. Melde hier Begehung und Montage und fülle das Abnahmeprotokoll aus." />;
  if (error) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Aufträge nicht verfügbar">Die Daten konnten nicht geladen werden. Bitte später erneut versuchen.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Skeleton rows={5} /></div>;
  if (!data.available || !data.phase2) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Noch nicht eingerichtet">Die Datenbank-Migration <code>0021_camera_phase2.sql</code> fehlt noch in Supabase.</EmptyState></Card></div>;

  // Admins (and the presentation) see every order that has an installer; installers get only their own from the database.
  const orders = data.orders.filter(order => data.admin ? Boolean(order.installer_id) : true);
  const open = orders.filter(isOpen);
  const done = orders.filter(order => !isOpen(order));

  async function act(body: Record<string, unknown>, success: string) {
    if (presenting) { setFlash({ tone: "good", text: "Vorführung: nichts gespeichert." }); return false; }
    setBusy(true);
    try {
      await sendCameraAction(body);
      setFlash({ tone: "good", text: success });
      await reload();
      return true;
    } catch (failure) {
      setFlash({ tone: "alert", text: errorText(failure, "Speichern fehlgeschlagen.") });
      return false;
    } finally { setBusy(false); }
  }

  const job = nextJob(orders, data);
  if (!job) return <div className="ui-page cp-page">{header}
    {flash && <p className={`cp-flash tone-${flash.tone}`} role="status">{flash.text}</p>}
    <Card><EmptyState icon={<HardHat size={22} />} title="Keine offenen Aufträge">Sobald Gymora deiner Firma einen Auftrag zuweist, erscheint er hier.</EmptyState></Card>
    <DoneOrders orders={done} /></div>;
  const { order: next } = job;
  const place = next.site ? [next.site.address, [next.site.postal_code, next.site.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  return <div className="ui-page cp-page">
    <div className="ck">
      <CockpitHead title={next.gym?.name ?? "Studio"} sub={place || "Adresse folgt"} figure={countdown(job.date) ?? `${job.cameras.length}`} figureText={job.date ? `${job.dateLabel} am ${formatDate(job.date)}` : job.cameras.length === 1 ? "Kamera" : "Kameras"} />
      <CameraRow cameras={job.cameras} />
      <div className="ck-row">
        <CockpitCard title="Vor Ort"><ul className="ck-list">
          <li><b>{next.contact_name}</b><span><a href={`tel:${next.contact_phone.replace(/[^+0-9]/g, "")}`}>{next.contact_phone}</a></span></li>
          {place && <li><b>{place}</b><span><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${next.gym?.name ?? ""} ${place}`)}`} target="_blank" rel="noreferrer">Karte öffnen</a></span></li>}
        </ul></CockpitCard>
        <OneThing attention={job.attention} calm={{ title: "Gerade nichts zu tun", text: job.waiting, label: "Auftrag ansehen", href: `#auftrag-${next.id}` }} more={open.length > 1 ? <p className="ck-others">{open.length - 1 === 1 ? "1 weiterer Auftrag" : `${open.length - 1} weitere Aufträge`} unten</p> : undefined} />
        <CockpitCard dark title="Der Raum"><dl className="ck-facts">
          <div><dt>Fläche</dt><dd>{next.floor_area_m2 != null ? `${next.floor_area_m2} m²` : "offen"}</dd></div>
          <div><dt>Deckenhöhe</dt><dd>{next.ceiling_height_m != null ? `${next.ceiling_height_m} m` : "offen"}</dd></div>
          <div><dt>Geräte</dt><dd>{next.device_count}</dd></div>
          <div><dt>Netzwerk</dt><dd>{next.network_ready ? "bereit" : "fehlt noch"}</dd></div>
        </dl></CockpitCard>
      </div>
    </div>
    {flash && <p className={`cp-flash tone-${flash.tone}`} role="status">{flash.text}</p>}
    {[next, ...open.filter(order => order.id !== next.id)].map(order => <div key={order.id} id={`auftrag-${order.id}`} className="ck-anchor"><InstallerOrder order={order} data={data} busy={busy} presenting={presenting} act={act} /></div>)}
    <DoneOrders orders={done} />
  </div>;
}

function DoneOrders({ orders: done }: { orders: CameraOrder[] }) {
  if (!done.length) return null;
  return <details className="cp-history cp-done"><summary>Abgeschlossen ({done.length})</summary><ul>
      {done.map(order => <li key={order.id}><time>{formatDate(order.live_at ?? order.updated_at)}</time><span>{order.gym?.name ?? "Studio"} · {STATUS_INFO[order.status].label}</span></li>)}
    </ul></details>;
}

function InstallerOrder({ order, data, busy, presenting, act }: { order: CameraOrder; data: CameraData; busy: boolean; presenting: boolean; act: (body: Record<string, unknown>, success: string) => Promise<boolean> }) {
  const [message, setMessage] = useState("");
  const pack = data.packages.find(item => item.id === order.package_id);
  const acceptance: Acceptance | null = data.acceptances?.find(item => item.order_id === order.id) ?? null;
  const notes = data.events.filter(event => event.order_id === order.id && event.kind === "note" && !event.internal);
  const info = STATUS_INFO[order.status];
  const address = order.site ? [order.site.address, [order.site.postal_code, order.site.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "";
  const canVisit = ["accepted", "site_visit", "installation"].includes(order.status);
  const canInstall = order.status === "site_visit" || order.status === "installation";
  const report = (step: "site_visit_done" | "installation_done") => {
    const question = step === "site_visit_done" ? "Begehung als erledigt melden? Das Studio sieht die Notiz." : "Montage als erledigt melden? Der Auftrag steht danach auf „Installiert“.";
    if (!window.confirm(question)) return;
    void act({ action: "installer_report", order_id: order.id, step, message }, step === "site_visit_done" ? "Begehung gemeldet." : "Montage gemeldet. Bitte jetzt das Abnahmeprotokoll ausfüllen.").then(ok => { if (ok) setMessage(""); });
  };
  return <Card className="cp-job" title={<span className="cp-status-title">{order.gym?.name ?? "Studio"}<Badge tone={info.tone}>{info.label}</Badge></span>}
    action={<small className="cp-muted">{pack?.name ?? order.package_id} · {pack?.cameras ?? "?"} Kameras</small>}>
    <div className="cp-job-grid">
      <ul className="cp-job-facts">
        <li><MapPin size={15} /><span>{address ? <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${order.gym?.name ?? ""} ${address}`)}`} target="_blank" rel="noreferrer">{address}</a> : "Adresse folgt"}</span></li>
        <li><Phone size={15} /><span>{order.contact_name} · <a href={`tel:${order.contact_phone.replace(/[^+0-9]/g, "")}`}>{order.contact_phone}</a></span></li>
        <li><CalendarClock size={15} /><span>Begehung: {order.site_visit_at ? formatDate(order.site_visit_at) : "noch offen"} · Montage: {order.installation_at ? formatDate(order.installation_at) : "noch offen"}</span></li>
        <li><ClipboardCheck size={15} /><span>{order.device_count} Geräte · {order.floor_area_m2 != null ? `${order.floor_area_m2} m²` : "Fläche ?"} · Decke {order.ceiling_height_m != null ? `${String(order.ceiling_height_m).replace(".", ",")} m` : "?"} · Netzwerk {yesNo(order.network_ready)} · Display {yesNo(order.display_wanted)}</span></li>
        {order.message && <li className="cp-job-message"><span>„{order.message}“</span></li>}
      </ul>
      {canVisit || canInstall ? <div className="cp-job-actions">
        <label>Notiz für Gymora und das Studio (optional)<textarea rows={2} maxLength={1800} value={message} onChange={event => setMessage(event.target.value)} placeholder="z. B. Kabelweg über die Decke, 4 Positionen markiert" /></label>
        <div className="cp-actions">
          <button type="button" className="ui-btn ui-btn-ghost" disabled={busy || !canVisit} onClick={() => report("site_visit_done")}><Check size={16} />Begehung erledigt</button>
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy || !canInstall} onClick={() => report("installation_done")}><HardHat size={16} />Montage erledigt</button>
        </div>
        {!canInstall && order.status === "accepted" && <small className="cp-muted">„Montage erledigt“ ist möglich, sobald Gymora die Begehung eingeplant hat.</small>}
      </div> : <p className="cp-job-wait">{order.status === "installed" && acceptance?.checks.length && acceptance.checks.every(checkDone) ? "Das Protokoll ist fertig. Jetzt unterschreibt der Studio-Inhaber." : WAITING[order.status] ?? ""}</p>}
    </div>
    <OrderPhotos orderId={order.id} presenting={presenting} allowUpload={false} />
    {(order.status === "installed" || acceptance) && <div className="cp-sign">
      <p className="cp-sign-title"><ClipboardCheck size={15} />Abnahmeprotokoll</p>
      <AcceptanceEditor order={order} acceptance={acceptance} cameras={pack?.cameras ?? 1} busy={busy}
        onSave={(checks, notes) => void act({ action: "acceptance_prepare", order_id: order.id, checks, notes }, "Protokoll gespeichert. Der Studio-Inhaber kann es jetzt unterschreiben.")} />
    </div>}
    {notes.length > 0 && <details className="cp-history"><summary>Notizen ({notes.length})</summary><ul>
      {[...notes].reverse().map(event => <li key={event.id}><time>{formatDate(event.created_at)}</time><span>{event.message}</span></li>)}
    </ul></details>}
  </Card>;
}
