"use client";

import { errorText } from "@/lib/error-text";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Cctv, ClipboardList, Database, HardHat, Inbox, Link2, Package, Plus, Save, Trash2, UserMinus } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Badge, Card, DefinitionList, Drawer, EmptyState, KpiGrid, PageHeader, Segmented, ScrollArea, Skeleton } from "@/components/portal/ui";
import { sendCameraAction, useCameraData } from "@/components/portal/use-camera-data";
import { AcceptanceEditor, AlertBanner, BillingBadge, OrderPhotos } from "@/components/portal/camera-phase2";
import { formatDate, formatDateTime, formatMoney, formatRelative } from "@/lib/portal/format";
import { ORDER_STATUSES, STATUS_INFO, type Acceptance, type CameraAlert, type CameraModel, type CameraOrder, type CameraPackage, type Installer, type OrderEvent, type OrderStatus } from "@/lib/camera/orders";

type Tab = "orders" | "packages" | "models" | "installers" | "alerts";
type Act = (body: Record<string, unknown>, success: string) => Promise<boolean>;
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
      setFlash({ tone: "alert", text: errorText(failure, "Speichern fehlgeschlagen.") });
      return false;
    }
  }

  const header = <PageHeader title="Kamera-Aufträge"
    description="Anfragen der Studios, Angebote, Termine mit dem Installationspartner, Paketpreise und die Liste geprüfter Kameras." />;
  if (error) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Aufträge nicht verfügbar">Die Daten konnten nicht geladen werden.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Skeleton rows={6} /></div>;
  if (!data.available) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Noch nicht eingerichtet">Die Datenbank-Migration <code>0020_camera_packages.sql</code> fehlt noch in Supabase.</EmptyState></Card></div>;

  const count = (statuses: OrderStatus[]) => data.orders.filter(order => statuses.includes(order.status)).length;
  const monthly = data.orders.filter(order => order.status === "live").reduce((sum, order) => sum + Number(order.quote_monthly ?? 0), 0);
  const visible = data.orders.filter(order => filter === "all" ? true : filter === "open" ? order.status !== "live" && order.status !== "cancelled" : order.status === filter);
  const selected = data.orders.find(order => order.id === selectedId) ?? null;
  const openAlerts = (data.alerts ?? []).filter(alert => !alert.resolved_at).length;

  return <div className="ui-page cp-page">
    {header}
    <KpiGrid items={[
      { label: "Neue Anfragen", value: count(["requested"]), hint: "warten auf ein Angebot", tone: count(["requested"]) ? "warn" : "neutral" },
      { label: "Angebote offen", value: count(["quoted"]), hint: "warten auf das Studio", tone: "info" },
      { label: "In Umsetzung", value: count(IN_PROGRESS), hint: "angenommen bis installiert", tone: "accent" },
      { label: "Live", value: count(["live"]), hint: `${formatMoney(monthly, data.packages[0]?.currency ?? "CHF")} pro Monat`, tone: "good" },
    ]} />
    {flash && <p className={`cp-flash tone-${flash.tone}`} role="status">{flash.text}</p>}
    {data.alerts && <AlertBanner alerts={data.alerts} showGym />}
    {!data.phase2 && <p className="cp-flash tone-alert">Installateure, Fotos, Abnahmeprotokoll, Abo und Störungsmeldungen brauchen die Migration <code>0021_camera_phase2.sql</code>.</p>}
    <Segmented label="Bereich" value={tab} onChange={setTab} options={[
      { value: "orders", label: "Aufträge", icon: <ClipboardList size={15} /> },
      { value: "packages", label: "Pakete & Preise", icon: <Package size={15} /> },
      { value: "models", label: "Geprüfte Kameras", icon: <Cctv size={15} /> },
      ...(data.phase2 ? [
        { value: "installers" as Tab, label: "Installateure", icon: <HardHat size={15} /> },
        { value: "alerts" as Tab, label: `Störungen${openAlerts ? ` (${openAlerts})` : ""}`, icon: <AlertTriangle size={15} /> },
      ] : []),
    ]} />

    {tab === "orders" && <Card flush className="cp-orders">
      <div className="ui-toolbar"><div className="ui-select"><select aria-label="Status" value={filter} onChange={event => setFilter(event.target.value as typeof filter)}>
        <option value="open">Offen</option><option value="all">Alle</option>
        {ORDER_STATUSES.map(status => <option key={status} value={status}>{STATUS_INFO[status].label}</option>)}
      </select></div><span className="ui-toolbar-spacer" /><small className="cp-muted">{visible.length} von {data.orders.length}</small></div>
      {visible.length ? <ScrollArea label="Kamera-Aufträge"><table className="ui-table">
        <thead><tr><th>Studio</th><th>Paket</th><th>Status</th><th className="is-right">Geräte</th><th className="is-right">Angebot</th><th>Nächster Termin</th>{data.phase2 && <><th>Installateur</th><th>Abo</th></>}<th>Eingang</th></tr></thead>
        <tbody>{visible.map(order => <tr key={order.id} onClick={() => setSelectedId(order.id)} tabIndex={0} onKeyDown={event => { if (event.key === "Enter") setSelectedId(order.id); }}>
          <td><b>{order.gym?.name ?? "Studio"}</b>{order.gym?.city ? <small className="cp-muted"> · {order.gym.city}</small> : null}</td>
          <td>{data.packages.find(item => item.id === order.package_id)?.name ?? order.package_id}</td>
          <td><Badge tone={STATUS_INFO[order.status].tone}>{STATUS_INFO[order.status].label}</Badge></td>
          <td className="is-right">{order.device_count}</td>
          <td className="is-right">{order.quote_setup != null ? `${formatMoney(order.quote_setup, order.quote_currency)} + ${formatMoney(order.quote_monthly, order.quote_currency)}/Mt.` : "—"}</td>
          <td>{nextDate(order)}</td>
          {data.phase2 && <><td>{order.installer_name || <span className="cp-muted">—</span>}</td><td>{order.billing_status && order.billing_status !== "none" ? <BillingBadge status={order.billing_status} /> : <span className="cp-muted">—</span>}</td></>}
          <td>{formatRelative(order.created_at)}</td>
        </tr>)}</tbody>
      </table></ScrollArea> : <EmptyState icon={<Inbox size={22} />} title="Keine Aufträge">{filter === "open" ? "Zurzeit gibt es keine offenen Anfragen." : "Für diesen Filter gibt es keine Aufträge."}</EmptyState>}
    </Card>}

    {tab === "packages" && <div className="cp-admin-packages">{data.packages.map(item => <PackageEditor key={item.id} item={item} onSave={changes => act({ action: "package_update", package_id: item.id, ...changes }, `${item.name} gespeichert.`)} />)}</div>}
    {tab === "models" && <ModelList models={data.models} act={act} />}
    {tab === "installers" && data.phase2 && <InstallerList installers={data.installers ?? []} orders={data.orders} act={act} />}
    {tab === "alerts" && data.phase2 && <AlertList alerts={data.alerts ?? []} />}

    {selected && <OrderDrawer key={selected.id} order={selected} packages={data.packages} events={data.events.filter(event => event.order_id === selected.id)} onClose={() => setSelectedId(null)} act={act}
      phase2={Boolean(data.phase2)} installers={data.installers ?? []} acceptance={data.acceptances?.find(item => item.order_id === selected.id) ?? null} presenting={presenting} />}
  </div>;
}

function OrderDrawer({ order, packages, events, onClose, act, phase2, installers, acceptance, presenting }: {
  order: CameraOrder; packages: CameraPackage[]; events: OrderEvent[]; onClose: () => void; act: Act;
  phase2: boolean; installers: Installer[]; acceptance: Acceptance | null; presenting: boolean;
}) {
  const pack = packages.find(item => item.id === order.package_id);
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [setup, setSetup] = useState(order.quote_setup != null ? String(order.quote_setup) : pack ? String(pack.setup_price) : "");
  const [monthly, setMonthly] = useState(order.quote_monthly != null ? String(order.quote_monthly) : pack ? String(pack.monthly_price) : "");
  const [note, setNote] = useState(order.quote_note);
  const [installer, setInstaller] = useState(order.installer_name);
  const [installerId, setInstallerId] = useState(order.installer_id ?? "");
  const pickInstaller = phase2 && installers.length > 0;
  const [visit, setVisit] = useState(toLocal(order.site_visit_at));
  const [install, setInstall] = useState(toLocal(order.installation_at));
  const [message, setMessage] = useState("");
  const [internal, setInternal] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (status === "quoted" && !setup && pack) setSetup(String(pack.setup_price)); }, [status, setup, pack]);
  const quoteMissing = status === "quoted" && (priceOrNull(setup) == null || priceOrNull(monthly) == null);

  async function save() {
    setBusy(true);
    // The assigned company gets access first; its name then follows on the order.
    const assigned = !pickInstaller || installerId === (order.installer_id ?? "") || await act({ action: "admin_assign", order_id: order.id, installer_id: installerId || null }, "Installateur zugewiesen.");
    if (assigned) await act({
      action: "admin_update", order_id: order.id, status, quote_setup: priceOrNull(setup), quote_monthly: priceOrNull(monthly), quote_note: note,
      ...(pickInstaller ? {} : { installer_name: installer }), site_visit_at: fromLocal(visit), installation_at: fromLocal(install),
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
        ...(order.site ? [{ label: "Adresse", value: [order.site.address, [order.site.postal_code, order.site.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—" }] : []),
        ...(phase2 ? [{ label: "Abo", value: <BillingBadge status={order.billing_status ?? "none"} /> }] : []),
      ]} />
      {phase2 && <OrderPhotos orderId={order.id} presenting={presenting} />}
    </section>
    <section className="cp-drawer-section"><h3>Angebot und Planung</h3>
      <div className="zx-form cp-form">
        <label>Status<select value={status} onChange={event => setStatus(event.target.value as OrderStatus)}>{ORDER_STATUSES.map(value => <option key={value} value={value}>{STATUS_INFO[value].label}</option>)}</select></label>
        <div className="cp-form-row is-two">
          <label>Einrichtung einmalig ({order.quote_currency})<input inputMode="decimal" value={setup} onChange={event => setSetup(event.target.value)} /></label>
          <label>Software pro Monat ({order.quote_currency})<input inputMode="decimal" value={monthly} onChange={event => setMonthly(event.target.value)} /></label>
        </div>
        {order.setup_paid_at !== undefined && Number(order.quote_setup ?? 0) > 0 && <div className="cp-setup-paid">
          <span>{order.setup_paid_at
            ? `Einrichtung bezahlt am ${formatDate(order.setup_paid_at)} (${order.setup_paid_via === "stripe" ? "über Stripe" : "separat"})`
            : "Einrichtung noch offen: Sie wird beim Abschluss des Abos automatisch mitbezahlt."}</span>
          {order.setup_paid_via !== "stripe" && <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={async () => { setBusy(true); await act({ action: "admin_setup_paid", order_id: order.id, paid: !order.setup_paid_at }, order.setup_paid_at ? "Einrichtung wieder als offen markiert." : "Einrichtung als bezahlt markiert."); setBusy(false); }}>{order.setup_paid_at ? "Als offen markieren" : "Separat bezahlt"}</button>}
        </div>}
        <label>Hinweis zum Angebot (sieht das Studio)<textarea rows={2} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} /></label>
        {pickInstaller
          ? <label>Installateur (erhält Zugang zum Auftrag)<select value={installerId} onChange={event => setInstallerId(event.target.value)}>
            <option value="">Noch keiner</option>
            {installers.filter(item => item.active || item.id === installerId).map(item => <option key={item.id} value={item.id}>{item.name}{item.active ? "" : " (inaktiv)"}{item.members.length ? "" : " · noch kein Konto"}</option>)}
          </select></label>
          : <label>Installationspartner<input maxLength={120} value={installer} onChange={event => setInstaller(event.target.value)} /></label>}
        <div className="cp-form-row is-two">
          <label>Begehung<input type="datetime-local" value={visit} onChange={event => setVisit(event.target.value)} /></label>
          <label>Montage<input type="datetime-local" value={install} onChange={event => setInstall(event.target.value)} /></label>
        </div>
      </div>
    </section>
    {phase2 && (order.status === "installed" || acceptance) && <section className="cp-drawer-section"><h3>Abnahmeprotokoll</h3>
      <AcceptanceEditor order={order} acceptance={acceptance} cameras={packages.find(item => item.id === order.package_id)?.cameras ?? 1} busy={busy}
        onSave={async (checks, notes) => { setBusy(true); await act({ action: "acceptance_prepare", order_id: order.id, checks, notes }, "Protokoll gespeichert. Der Inhaber kann es im Portal unterschreiben."); setBusy(false); }} />
    </section>}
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

const MODEL_STATUS: Record<CameraModel["status"], { label: string; tone: "good" | "info" | "neutral" }> = { approved: { label: "Freigegeben", tone: "good" }, testing: { label: "Im Test", tone: "info" }, retired: { label: "Ausgemustert", tone: "neutral" } };

function ModelList({ models, act }: { models: CameraModel[]; act: (body: Record<string, unknown>, success: string) => Promise<boolean> }) {
  const empty = { manufacturer: "", model: "", specs: "", notes: "", status: "testing" as CameraModel["status"] };
  const [draft, setDraft] = useState(empty);
  const sorted = useMemo(() => [...models].sort((a, b) => a.status.localeCompare(b.status) || a.manufacturer.localeCompare(b.manufacturer)), [models]);
  const valid = draft.manufacturer.trim().length >= 2 && draft.model.trim().length >= 1;
  return <Card flush title="Geprüfte Kameras" action={<small className="cp-muted">Studios sehen nur freigegebene Modelle</small>}>
    {sorted.length ? <ScrollArea label="Kamera-Modelle"><table className="ui-table cp-models">
      <thead><tr><th>Hersteller</th><th>Modell</th><th>Eigenschaften</th><th>Hinweis</th><th>Status</th><th><span className="sr-only">Aktion</span></th></tr></thead>
      <tbody>{sorted.map(model => <tr key={model.id}>
        <td>{model.manufacturer}</td><td><b>{model.model}</b></td><td>{model.specs}</td><td>{model.notes}</td>
        <td><div className="ui-select cp-inline-select"><select aria-label={`Status ${model.model}`} value={model.status} onChange={event => void act({ action: "model_update", model_id: model.id, status: event.target.value }, `${model.model}: ${MODEL_STATUS[event.target.value as CameraModel["status"]].label}.`)}>
          {Object.entries(MODEL_STATUS).map(([value, info]) => <option key={value} value={value}>{info.label}</option>)}
        </select></div></td>
        <td><button type="button" className="ui-btn ui-btn-danger ui-btn-icon" aria-label={`${model.model} löschen`} onClick={() => { if (window.confirm(`${model.manufacturer} ${model.model} löschen?`)) void act({ action: "model_delete", model_id: model.id }, "Kamera gelöscht."); }}><Trash2 size={15} /></button></td>
      </tr>)}</tbody>
    </table></ScrollArea> : <EmptyState icon={<Cctv size={22} />} title="Noch keine Kameras">Trage die Modelle des Installationspartners ein und gib sie nach dem Test mit dem Worker frei.</EmptyState>}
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

function InstallerList({ installers, orders, act }: { installers: Installer[]; orders: CameraOrder[]; act: Act }) {
  const [draft, setDraft] = useState({ name: "", contact_email: "", phone: "" });
  const [emails, setEmails] = useState<Record<string, string>>({});
  const valid = draft.name.trim().length >= 2 && (draft.contact_email === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.contact_email));
  return <div className="cp-installers">
    <p className="cp-muted">Ein Installateur ist eine Firma. Verknüpfte Konten sehen unter <code>/installateur</code> nur die Aufträge, die ihrer Firma zugewiesen sind: Studio, Adresse, Kontakt, Termine und Fotos, aber keine Preise.</p>
    {installers.map(item => {
      const open = orders.filter(order => order.installer_id === item.id && order.status !== "live" && order.status !== "cancelled").length;
      const email = emails[item.id] ?? "";
      return <Card key={item.id} title={<span className="cp-status-title">{item.name}{!item.active && <Badge tone="neutral">inaktiv</Badge>}</span>} action={<small className="cp-muted">{open} offene Aufträge</small>}>
        <DefinitionList items={[
          { label: "E-Mail", value: item.contact_email ? <a href={`mailto:${item.contact_email}`}>{item.contact_email}</a> : "—" },
          { label: "Telefon", value: item.phone || "—" },
        ]} />
        <ul className="cp-members">{item.members.length ? item.members.map(member => <li key={member.user_id}>
          <span><b>{member.name || member.email}</b>{member.name && <small className="cp-muted"> · {member.email}</small>}</span>
          <button type="button" className="ui-btn ui-btn-ghost ui-btn-icon" aria-label={`${member.email} entfernen`} onClick={() => { if (window.confirm(`Zugang von ${member.email} entfernen?`)) void act({ action: "installer_unlink", installer_id: item.id, user_id: member.user_id }, "Zugang entfernt."); }}><UserMinus size={15} /></button>
        </li>) : <li className="cp-muted">Noch kein Konto verknüpft.</li>}</ul>
        <form className="zx-form cp-form cp-link-form" onSubmit={async event => { event.preventDefault(); if (email && await act({ action: "installer_link", installer_id: item.id, email }, `${email} verknüpft.`)) setEmails({ ...emails, [item.id]: "" }); }}>
          <label>Konto verknüpfen (E-Mail eines registrierten Kontos)<input type="email" value={email} maxLength={200} onChange={event => setEmails({ ...emails, [item.id]: event.target.value })} placeholder="techniker@firma.ch" /></label>
          <div className="zx-form-actions">
            <button type="submit" className="ui-btn ui-btn-primary" disabled={!email}><Link2 size={16} />Verknüpfen</button>
            <label className="cp-check"><input type="checkbox" checked={item.active} onChange={event => void act({ action: "installer_update", installer_id: item.id, active: event.target.checked }, event.target.checked ? "Installateur aktiviert." : "Installateur deaktiviert. Seine Konten sehen keine Aufträge mehr.")} />Aktiv</label>
          </div>
        </form>
      </Card>;
    })}
    <Card title="Neuer Installateur">
      <form className="zx-form cp-form" onSubmit={async event => { event.preventDefault(); if (valid && await act({ action: "installer_create", ...draft }, `${draft.name} angelegt.`)) setDraft({ name: "", contact_email: "", phone: "" }); }}>
        <div className="cp-form-row">
          <label>Firma<input value={draft.name} maxLength={120} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="Montage Partner AG" /></label>
          <label>E-Mail<input type="email" value={draft.contact_email} maxLength={200} onChange={event => setDraft({ ...draft, contact_email: event.target.value })} /></label>
          <label>Telefon<input type="tel" value={draft.phone} maxLength={40} onChange={event => setDraft({ ...draft, phone: event.target.value })} /></label>
        </div>
        <div className="zx-form-actions"><button type="submit" className="ui-btn ui-btn-primary" disabled={!valid}><Plus size={16} />Installateur anlegen</button></div>
      </form>
    </Card>
  </div>;
}

function AlertList({ alerts }: { alerts: CameraAlert[] }) {
  if (!alerts.length) return <Card><EmptyState icon={<AlertTriangle size={22} />} title="Keine Störungen">In den letzten 30 Tagen war keine Kamera länger als 30 Minuten offline.</EmptyState></Card>;
  return <Card flush title="Störungen der letzten 30 Tage" action={<small className="cp-muted">Prüfung alle 15 Minuten</small>}>
    <ScrollArea label="Störungen der letzten 30 Tage"><table className="ui-table">
      <thead><tr><th>Studio</th><th>Kamera</th><th>Status</th><th>Seit</th><th>Behoben</th><th>E-Mail</th></tr></thead>
      <tbody>{alerts.map(alert => <tr key={alert.id}>
        <td><b>{alert.gym_name || "Studio"}</b></td><td>{alert.camera_name}</td>
        <td>{alert.resolved_at ? <Badge tone="good">behoben</Badge> : <Badge tone="alert">offline</Badge>}</td>
        <td>{formatDateTime(alert.started_at)}</td><td>{alert.resolved_at ? formatDateTime(alert.resolved_at) : "—"}</td>
        <td>{alert.email_sent ? "gesendet" : <span className="cp-muted">nur Portal</span>}</td>
      </tr>)}</tbody>
    </table></ScrollArea>
  </Card>;
}
