"use client";

import { useEffect, useMemo, useState } from "react";
import { Cctv, ClipboardList, Database, Inbox, Package, Plus, Save, Trash2 } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Badge, Card, DefinitionList, Drawer, EmptyState, KpiGrid, PageHeader, Segmented, Skeleton } from "@/components/portal/ui";
import { sendCameraAction, useCameraData } from "@/components/portal/use-camera-data";
import { formatDate, formatMoney, formatRelative } from "@/lib/portal/format";
import { ORDER_STATUSES, STATUS_INFO, type CameraModel, type CameraOrder, type CameraPackage, type OrderEvent, type OrderStatus } from "@/lib/camera/orders";

type Tab = "orders" | "packages" | "models";
type Flash = { tone: "good" | "alert"; text: string } | null;
const IN_PROGRESS: OrderStatus[] = ["accepted", "site_visit", "installation", "installed"];
const yesNo = (value: boolean) => value ? "Ja" : "Nein";
/** datetime-local works in local time; the API stores ISO timestamps. */
const toLocal = (value: string | null) => { if (!value) return ""; const date = new Date(value); return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const fromLocal = (value: string) => value ? new Date(value).toISOString() : null;
const priceOrNull = (value: string) => value.trim() === "" ? null : Number(value.replace(/['\s]/g, "").replace(",", "."));

function nextDate(order: CameraOrder) {
  const upcoming = [order.site_visit_at && { label: "Begehung", at: order.site_visit_at }, order.installation_at && { label: "Montage", at: order.installation_at }]
    .filter((item): item is { label: string; at: string } => Boolean(item)).filter(item => Date.parse(item.at) >= Date.now() - 86_400_000)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return upcoming[0] ? `${upcoming[0].label} ${formatDate(upcoming[0].at)}` : "—";
}

export function CameraOrdersAdmin() {
  const presenting = usePresentation();
  const { data, error, reload } = useCameraData(presenting);
  const [tab, setTab] = useState<Tab>("orders");
  const [filter, setFilter] = useState<"open" | "all" | OrderStatus>("open");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flash, setFlash] = useState<Flash>(null);

  async function act(body: Record<string, unknown>, success: string) {
    if (presenting) { setFlash({ tone: "good", text: "Vorführung: nichts gespeichert." }); return true; }
    try {
      await sendCameraAction(body);
      setFlash({ tone: "good", text: success });
      await reload();
      return true;
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Speichern fehlgeschlagen." });
      return false;
    }
  }

  const header = <PageHeader eyebrow="Wachstum / Kamera-Paket" title="Kamera-Aufträge"
    description="Anfragen der Studios, Angebote, Termine mit dem Installationspartner, Paketpreise und die Liste geprüfter Kameras." />;
  if (error) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Aufträge nicht verfügbar">Die Daten konnten nicht geladen werden.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Skeleton rows={6} /></div>;
  if (!data.available) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Noch nicht eingerichtet">Die Datenbank-Migration <code>0020_camera_packages.sql</code> fehlt noch in Supabase.</EmptyState></Card></div>;

  const count = (statuses: OrderStatus[]) => data.orders.filter(order => statuses.includes(order.status)).length;
  const monthly = data.orders.filter(order => order.status === "live").reduce((sum, order) => sum + Number(order.quote_monthly ?? 0), 0);
  const visible = data.orders.filter(order => filter === "all" ? true : filter === "open" ? order.status !== "live" && order.status !== "cancelled" : order.status === filter);
  const selected = data.orders.find(order => order.id === selectedId) ?? null;

  return <div className="ui-page cp-page">
    {header}
    <KpiGrid items={[
      { label: "Neue Anfragen", value: count(["requested"]), hint: "warten auf ein Angebot", tone: count(["requested"]) ? "warn" : "neutral" },
      { label: "Angebote offen", value: count(["quoted"]), hint: "warten auf das Studio", tone: "info" },
      { label: "In Umsetzung", value: count(IN_PROGRESS), hint: "angenommen bis installiert", tone: "accent" },
      { label: "Live", value: count(["live"]), hint: `${formatMoney(monthly, data.packages[0]?.currency ?? "CHF")} pro Monat`, tone: "good" },
    ]} />
    {flash && <p className={`cp-flash tone-${flash.tone}`} role="status">{flash.text}</p>}
    <Segmented label="Bereich" value={tab} onChange={setTab} options={[
      { value: "orders", label: "Aufträge", icon: <ClipboardList size={15} /> },
      { value: "packages", label: "Pakete & Preise", icon: <Package size={15} /> },
      { value: "models", label: "Geprüfte Kameras", icon: <Cctv size={15} /> },
    ]} />

    {tab === "orders" && <Card flush className="cp-orders">
      <div className="ui-toolbar"><div className="ui-select"><select aria-label="Status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
        <option value="open">Offen</option><option value="all">Alle</option>
        {ORDER_STATUSES.map(status => <option key={status} value={status}>{STATUS_INFO[status].label}</option>)}
      </select></div><span className="ui-toolbar-spacer" /><small className="cp-muted">{visible.length} von {data.orders.length}</small></div>
      {visible.length ? <div className="ui-table-wrap"><table className="ui-table">
        <thead><tr><th>Studio</th><th>Paket</th><th>Status</th><th className="is-right">Geräte</th><th className="is-right">Angebot</th><th>Nächster Termin</th><th>Eingang</th></tr></thead>
        <tbody>{visible.map(order => <tr key={order.id} onClick={() => setSelectedId(order.id)} tabIndex={0} onKeyDown={event => { if (event.key === "Enter") setSelectedId(order.id); }}>
          <td><b>{order.gym?.name ?? "Studio"}</b>{order.gym?.city ? <small className="cp-muted"> · {order.gym.city}</small> : null}</td>
          <td>{data.packages.find(item => item.id === order.package_id)?.name ?? order.package_id}</td>
          <td><Badge tone={STATUS_INFO[order.status].tone}>{STATUS_INFO[order.status].label}</Badge></td>
          <td className="is-right">{order.device_count}</td>
          <td className="is-right">{order.quote_setup != null ? `${formatMoney(order.quote_setup, order.quote_currency)} + ${formatMoney(order.quote_monthly, order.quote_currency)}/Mt.` : "—"}</td>
          <td>{nextDate(order)}</td>
          <td>{formatRelative(order.created_at)}</td>
        </tr>)}</tbody>
      </table></div> : <EmptyState icon={<Inbox size={22} />} title="Keine Aufträge">{filter === "open" ? "Zurzeit gibt es keine offenen Anfragen." : "Für diesen Filter gibt es keine Aufträge."}</EmptyState>}
    </Card>}

    {tab === "packages" && <div className="cp-admin-packages">{data.packages.map(item => <PackageEditor key={item.id} item={item} onSave={changes => act({ action: "package_update", package_id: item.id, ...changes }, `${item.name} gespeichert.`)} />)}</div>}
    {tab === "models" && <ModelList models={data.models} act={act} />}

    {selected && <OrderDrawer key={selected.id} order={selected} packages={data.packages} events={data.events.filter(event => event.order_id === selected.id)} onClose={() => setSelectedId(null)} act={act} />}
  </div>;
}

function OrderDrawer({ order, packages, events, onClose, act }: { order: CameraOrder; packages: CameraPackage[]; events: OrderEvent[]; onClose: () => void; act: (body: Record<string, unknown>, success: string) => Promise<boolean> }) {
  const pack = packages.find(item => item.id === order.package_id);
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [setup, setSetup] = useState(order.quote_setup != null ? String(order.quote_setup) : pack ? String(pack.setup_price) : "");
  const [monthly, setMonthly] = useState(order.quote_monthly != null ? String(order.quote_monthly) : pack ? String(pack.monthly_price) : "");
  const [note, setNote] = useState(order.quote_note);
  const [installer, setInstaller] = useState(order.installer_name);
  const [visit, setVisit] = useState(toLocal(order.site_visit_at));
  const [install, setInstall] = useState(toLocal(order.installation_at));
  const [message, setMessage] = useState("");
  const [internal, setInternal] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (status === "quoted" && !setup && pack) setSetup(String(pack.setup_price)); }, [status, setup, pack]);
  const quoteMissing = status === "quoted" && (priceOrNull(setup) == null || priceOrNull(monthly) == null);

  async function save() {
    setBusy(true);
    await act({
      action: "admin_update", order_id: order.id, status, quote_setup: priceOrNull(setup), quote_monthly: priceOrNull(monthly), quote_note: note,
      installer_name: installer, site_visit_at: fromLocal(visit), installation_at: fromLocal(install),
    }, "Auftrag gespeichert.");
    setBusy(false);
  }
  async function addNote() {
    setBusy(true);
    if (await act({ action: "admin_note", order_id: order.id, message, internal }, internal ? "Interne Notiz gespeichert." : "Notiz für das Studio gespeichert.")) setMessage("");
    setBusy(false);
  }

  return <Drawer open wide title={order.gym?.name ?? "Auftrag"} subtitle={<><Badge tone={STATUS_INFO[order.status].tone}>{STATUS_INFO[order.status].label}</Badge> {pack?.name ?? order.package_id} · eingegangen {formatDate(order.created_at)}</>} onClose={onClose}
    footer={<div className="zx-form-actions"><button type="button" className="ui-btn ui-btn-primary" disabled={busy || quoteMissing} onClick={save}><Save size={16} />Speichern</button><button type="button" className="ui-btn ui-btn-ghost" onClick={onClose}>Schliessen</button>{quoteMissing && <small className="cp-muted">Für „Angebot versendet“ beide Preise eintragen.</small>}</div>}>
    <section className="cp-drawer-section"><h3>Anfrage</h3>
      <DefinitionList items={[
        { label: "Ansprechperson", value: <>{order.contact_name} · <a href={`tel:${order.contact_phone.replace(/[^+0-9]/g, "")}`}>{order.contact_phone}</a></> },
        { label: "Geräte mit Ampel", value: order.device_count },
        { label: "Fläche / Deckenhöhe", value: `${order.floor_area_m2 != null ? `${order.floor_area_m2} m²` : "—"} / ${order.ceiling_height_m != null ? `${String(order.ceiling_height_m).replace(".", ",")} m` : "—"}` },
        { label: "Netzwerk vorhanden", value: yesNo(order.network_ready) },
        { label: "Display / Wiederholungszähler", value: `${yesNo(order.display_wanted)} / ${yesNo(order.pose_wanted)}` },
        { label: "Wunschzeitraum", value: order.preferred_period || "—" },
        ...(order.message ? [{ label: "Nachricht", value: order.message }] : []),
      ]} />
    </section>
    <section className="cp-drawer-section"><h3>Angebot und Planung</h3>
      <div className="zx-form cp-form">
        <label>Status<select value={status} onChange={event => setStatus(event.target.value as OrderStatus)}>{ORDER_STATUSES.map(value => <option key={value} value={value}>{STATUS_INFO[value].label}</option>)}</select></label>
        <div className="cp-form-row is-two">
          <label>Einrichtung einmalig ({order.quote_currency})<input inputMode="decimal" value={setup} onChange={event => setSetup(event.target.value)} /></label>
          <label>Software pro Monat ({order.quote_currency})<input inputMode="decimal" value={monthly} onChange={event => setMonthly(event.target.value)} /></label>
        </div>
        <label>Hinweis zum Angebot (sieht das Studio)<textarea rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} /></label>
        <label>Installationspartner<input maxLength={120} value={installer} onChange={event => setInstaller(event.target.value)} /></label>
        <div className="cp-form-row is-two">
          <label>Begehung<input type="datetime-local" value={visit} onChange={event => setVisit(event.target.value)} /></label>
          <label>Montage<input type="datetime-local" value={install} onChange={event => setInstall(event.target.value)} /></label>
        </div>
      </div>
    </section>
    <section className="cp-drawer-section"><h3>Verlauf und Notizen</h3>
      <div className="zx-form cp-form">
        <label>Neue Notiz<textarea rows={2} maxLength={2000} value={message} onChange={event => setMessage(event.target.value)} placeholder="z. B. Installateur hat den Termin bestätigt" /></label>
        <div className="zx-form-actions">
          <label className="cp-check"><input type="checkbox" checked={internal} onChange={event => setInternal(event.target.checked)} />Nur intern (das Studio sieht sie nicht)</label>
          <button type="button" className="ui-btn ui-btn-ghost" disabled={busy || !message.trim()} onClick={addNote}><Plus size={16} />Notiz hinzufügen</button>
        </div>
      </div>
      <ul className="cp-events">{[...events].reverse().map(event => <li key={event.id}>
        <time>{formatDate(event.created_at)}</time>
        <span>{event.kind === "status" && event.status ? <Badge tone={STATUS_INFO[event.status]?.tone ?? "neutral"}>{STATUS_INFO[event.status]?.label ?? event.status}</Badge> : event.message}</span>
        {event.internal && <Badge tone="neutral" dot={false}>intern</Badge>}
      </li>)}</ul>
    </section>
  </Drawer>;
}

function PackageEditor({ item, onSave }: { item: CameraPackage; onSave: (changes: Record<string, unknown>) => Promise<boolean> }) {
  const [setup, setSetup] = useState(String(item.setup_price));
  const [monthly, setMonthly] = useState(String(item.monthly_price));
  const [rent, setRent] = useState(item.rent_monthly_price != null ? String(item.rent_monthly_price) : "");
  const [tagline, setTagline] = useState(item.tagline);
  const [active, setActive] = useState(item.active);
  const [busy, setBusy] = useState(false);
  const valid = [setup, monthly].every(value => priceOrNull(value) != null && Number.isFinite(priceOrNull(value))) && (rent === "" || Number.isFinite(priceOrNull(rent)));
  return <Card title={<span className="cp-status-title">{item.name}{!active && <Badge tone="neutral">ausgeblendet</Badge>}</span>} action={<small className="cp-muted">{item.cameras} Kameras · bis {item.max_devices} Geräte</small>}>
    <div className="zx-form cp-form">
      <label>Kurzbeschreibung<input maxLength={160} value={tagline} onChange={event => setTagline(event.target.value)} /></label>
      <div className="cp-form-row">
        <label>Einrichtung ({item.currency})<input inputMode="decimal" value={setup} onChange={event => setSetup(event.target.value)} /></label>
        <label>Monatlich ({item.currency})<input inputMode="decimal" value={monthly} onChange={event => setMonthly(event.target.value)} /></label>
        <label>Miete/Monat ({item.currency})<input inputMode="decimal" value={rent} onChange={event => setRent(event.target.value)} placeholder="leer = keine Miete" /></label>
      </div>
      <div className="zx-form-actions">
        <label className="cp-check"><input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />Für Studios sichtbar</label>
        <button type="button" className="ui-btn ui-btn-primary" disabled={!valid || busy} onClick={async () => { setBusy(true); await onSave({ tagline, setup_price: priceOrNull(setup), monthly_price: priceOrNull(monthly), rent_monthly_price: priceOrNull(rent), active }); setBusy(false); }}><Save size={16} />Speichern</button>
      </div>
    </div>
  </Card>;
}

const MODEL_STATUS: Record<CameraModel["status"], { label: string; tone: "good" | "warn" | "neutral" }> = { approved: { label: "Freigegeben", tone: "good" }, testing: { label: "Im Test", tone: "warn" }, retired: { label: "Ausgemustert", tone: "neutral" } };

function ModelList({ models, act }: { models: CameraModel[]; act: (body: Record<string, unknown>, success: string) => Promise<boolean> }) {
  const empty = { manufacturer: "", model: "", specs: "", notes: "", status: "testing" as CameraModel["status"] };
  const [draft, setDraft] = useState(empty);
  const sorted = useMemo(() => [...models].sort((a, b) => a.status.localeCompare(b.status) || a.manufacturer.localeCompare(b.manufacturer)), [models]);
  const valid = draft.manufacturer.trim().length >= 2 && draft.model.trim().length >= 1;
  return <Card flush title="Geprüfte Kameras" action={<small className="cp-muted">Studios sehen nur freigegebene Modelle</small>}>
    {sorted.length ? <div className="ui-table-wrap"><table className="ui-table cp-models">
      <thead><tr><th>Hersteller</th><th>Modell</th><th>Eigenschaften</th><th>Hinweis</th><th>Status</th><th /></tr></thead>
      <tbody>{sorted.map(model => <tr key={model.id}>
        <td>{model.manufacturer}</td><td><b>{model.model}</b></td><td>{model.specs}</td><td>{model.notes}</td>
        <td><div className="ui-select cp-inline-select"><select aria-label={`Status ${model.model}`} value={model.status} onChange={event => void act({ action: "model_update", model_id: model.id, status: event.target.value }, `${model.model}: ${MODEL_STATUS[event.target.value as CameraModel["status"]].label}.`)}>
          {Object.entries(MODEL_STATUS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
        </select></div></td>
        <td><button type="button" className="ui-btn ui-btn-danger ui-btn-icon" aria-label={`${model.model} löschen`} onClick={() => { if (window.confirm(`${model.manufacturer} ${model.model} löschen?`)) void act({ action: "model_delete", model_id: model.id }, "Kamera gelöscht."); }}><Trash2 size={15} /></button></td>
      </tr>)}</tbody>
    </table></div> : <EmptyState icon={<Cctv size={22} />} title="Noch keine Kameras">Trage die Modelle des Installationspartners ein und gib sie nach dem Test mit dem Worker frei.</EmptyState>}
    <form className="zx-form cp-form cp-model-new" onSubmit={async event => { event.preventDefault(); if (valid && await act({ action: "model_create", ...draft }, "Kamera hinzugefügt.")) setDraft(empty); }}>
      <div className="cp-form-row is-four">
        <label>Hersteller<input value={draft.manufacturer} maxLength={60} onChange={event => setDraft({ ...draft, manufacturer: event.target.value })} /></label>
        <label>Modell<input value={draft.model} maxLength={80} onChange={event => setDraft({ ...draft, model: event.target.value })} /></label>
        <label>Eigenschaften<input value={draft.specs} maxLength={200} placeholder="4 MP, 103°, PoE, RTSP" onChange={event => setDraft({ ...draft, specs: event.target.value })} /></label>
        <label>Status<select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as CameraModel["status"] })}>{Object.entries(MODEL_STATUS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}</select></label>
      </div>
      <label>Hinweis<input value={draft.notes} maxLength={500} placeholder="z. B. für Deckenmontage, Infrarot abschaltbar" onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
      <div className="zx-form-actions"><button type="submit" className="ui-btn ui-btn-primary" disabled={!valid}><Plus size={16} />Kamera hinzufügen</button></div>
    </form>
  </Card>;
}
