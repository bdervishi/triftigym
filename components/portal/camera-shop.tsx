"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Cctv, Check, CreditCard, Database, EyeOff, Lock, MonitorPlay, ShieldCheck, SquareDashedMousePointer, Wrench } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Badge, Card, Drawer, EmptyState, PageHeader, Skeleton } from "@/components/portal/ui";
import { sendCameraAction, useCameraData } from "@/components/portal/use-camera-data";
import { AcceptanceSign, AlertBanner, BillingBadge, OrderPhotos, PhotoPicker, uploadOrderPhotos } from "@/components/portal/camera-phase2";
import { formatDate, formatMoney } from "@/lib/portal/format";
import { monthlyFee, setupFee } from "@/lib/camera/vat";
import {
  ERROR_TEXT, ORDER_STEPS, STATUS_INFO, billingPossible, isOpen, nextStep, openSetupFee, photosEditable, stepIndex, suggestPackage,
  type CameraData, type CameraGym, type CameraOrder, type CameraPackage, type OrderEvent,
} from "@/lib/camera/orders";

type Flash = { tone: "good" | "alert"; text: string } | null;
type Form = {
  gym_id: string; package_id: string; device_count: string; floor_area_m2: string; ceiling_height_m: string; network_ready: boolean; display_wanted: boolean;
  pose_wanted: boolean; preferred_period: string; contact_name: string; contact_phone: string; message: string;
};
const STEP_SHORT: Record<string, string> = { requested: "Anfrage", quoted: "Angebot", accepted: "Angenommen", site_visit: "Begehung", installation: "Montage", installed: "Installiert", live: "Live" };
const emptyForm = (gymId: string, packageId: string): Form => ({
  gym_id: gymId, package_id: packageId, device_count: "", floor_area_m2: "", ceiling_height_m: "", network_ready: false, display_wanted: false,
  pose_wanted: false, preferred_period: "", contact_name: "", contact_phone: "", message: "",
});
const numberOrNull = (value: string) => value.trim() === "" ? null : Number(value.replace(",", "."));
const GYM_KEY = "gymora.camera.gym";

export function CameraShop() {
  const presenting = usePresentation();
  const { data, error, reload } = useCameraData(presenting);
  const [gymId, setGymId] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [flash, setFlash] = useState<Flash>(null);
  const [busy, setBusy] = useState(false);

  // Back from Stripe Checkout.
  useEffect(() => {
    const billing = new URLSearchParams(window.location.search).get("billing");
    if (billing === "success") setFlash({ tone: "good", text: "Danke! Das Abo ist abgeschlossen. Der Status wird aktualisiert, sobald Stripe die Zahlung bestätigt." });
    if (billing === "cancelled") setFlash({ tone: "alert", text: "Abo nicht abgeschlossen. Es wurde nichts belastet." });
    if (billing) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!data?.gyms.length) return;
    let stored = "";
    try { stored = localStorage.getItem(GYM_KEY) ?? ""; } catch { /* optional */ }
    setGymId(current => data.gyms.some(gym => gym.id === current) ? current : data.gyms.find(gym => gym.id === stored)?.id ?? data.gyms[0].id);
  }, [data]);
  useEffect(() => { if (gymId) try { localStorage.setItem(GYM_KEY, gymId); } catch { /* optional */ } }, [gymId]);

  const header = <PageHeader eyebrow="Studio / Kameras" title="Kamera-Paket"
    description="Kameras, Montage und Einrichtung aus einer Hand. Danach zeigen Live Floor, Geräte-Ampel und Eingangs-Display, welche Geräte frei sind. Die Bilder bleiben im Studio." />;

  if (error) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Kamera-Paket nicht verfügbar">Die Daten konnten nicht geladen werden. Bitte später erneut versuchen.</EmptyState></Card></div>;
  if (!data) return <div className="ui-page">{header}<Skeleton rows={5} /></div>;
  if (!data.available) return <div className="ui-page">{header}<Card><EmptyState icon={<Database size={22} />} title="Noch nicht eingerichtet">Die Datenbank-Migration <code>0020_camera_packages.sql</code> fehlt noch in Supabase.</EmptyState></Card></div>;

  const gym = data.gyms.find(item => item.id === gymId) ?? null;
  const orders = data.orders.filter(order => order.gym_id === (gym?.id ?? data.orders[0]?.gym_id));
  const current = orders.find(isOpen) ?? orders[0] ?? null;
  const blocked = Boolean(current && isOpen(current));
  const packages = data.packages.filter(item => item.active);

  function openForm(packageId: string) {
    setFlash(null);
    setFiles([]);
    setForm(emptyForm(gym?.id ?? "", packageId));
  }

  async function submit() {
    if (!form) return;
    if (presenting) { setForm(null); setFlash({ tone: "good", text: "Vorführung: Die Anfrage wurde nicht gesendet." }); return; }
    setBusy(true);
    try {
      const created = await sendCameraAction({
        action: "request", gym_id: form.gym_id, package_id: form.package_id, device_count: Number(form.device_count),
        floor_area_m2: numberOrNull(form.floor_area_m2), ceiling_height_m: numberOrNull(form.ceiling_height_m),
        network_ready: form.network_ready, display_wanted: form.display_wanted, pose_wanted: form.pose_wanted,
        preferred_period: form.preferred_period, contact_name: form.contact_name, contact_phone: form.contact_phone, message: form.message,
      });
      setForm(null);
      let photoNote = "";
      if (files.length && created.order_id) {
        try { await uploadOrderPhotos(created.order_id, files); } catch (failure) { photoNote = ` ${failure instanceof Error ? failure.message : ERROR_TEXT.photo_upload_failed} Du kannst die Fotos unten in der Anfrage nochmals hinzufügen.`; }
      }
      setFiles([]);
      setFlash({ tone: photoNote ? "alert" : "good", text: `Danke! Die Anfrage ist bei Gymora eingegangen. Du siehst den Stand oben auf dieser Seite.${photoNote}` });
      await reload();
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Senden fehlgeschlagen." });
    } finally { setBusy(false); }
  }

  async function sign(order: CameraOrder, name: string) {
    if (!window.confirm("Abnahme verbindlich bestätigen? Danach ist das Kamera-Paket live.")) return;
    if (presenting) { setFlash({ tone: "good", text: "Vorführung: nichts gespeichert." }); return; }
    setBusy(true);
    try {
      await sendCameraAction({ action: "acceptance_sign", order_id: order.id, signed_name: name });
      setFlash({ tone: "good", text: "Abnahme bestätigt. Das Kamera-Paket ist jetzt live." });
      await reload();
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Speichern fehlgeschlagen." });
    } finally { setBusy(false); }
  }

  async function subscribe(order: CameraOrder) {
    if (presenting) { setFlash({ tone: "good", text: "Vorführung: Hier öffnet sich die sichere Zahlungsseite von Stripe." }); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/camera-orders/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: order.id }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.url) throw new Error(ERROR_TEXT[result.error] ?? "Die Zahlung konnte nicht gestartet werden. Bitte erneut versuchen.");
      window.location.assign(result.url);
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Die Zahlung konnte nicht gestartet werden." });
      setBusy(false);
    }
  }

  async function respond(order: CameraOrder, decision: "accept" | "decline" | "withdraw") {
    const question = decision === "accept" ? "Angebot verbindlich annehmen?" : decision === "decline" ? "Angebot ablehnen?" : "Anfrage zurückziehen?";
    if (!window.confirm(question)) return;
    if (presenting) { setFlash({ tone: "good", text: "Vorführung: nichts gespeichert." }); return; }
    setBusy(true);
    try {
      await sendCameraAction({ action: "respond", order_id: order.id, decision });
      setFlash({ tone: "good", text: decision === "accept" ? "Angebot angenommen. Gymora plant jetzt die Begehung." : decision === "decline" ? "Angebot abgelehnt." : "Anfrage zurückgezogen." });
      await reload();
    } catch (failure) {
      setFlash({ tone: "alert", text: failure instanceof Error ? failure.message : "Speichern fehlgeschlagen." });
    } finally { setBusy(false); }
  }

  return <div className="ui-page cp-page">
    {header}
    {data.gyms.length > 1 && <div className="cp-gympick ui-select"><label>Studio<select value={gymId} onChange={event => setGymId(event.target.value)}>
      {data.gyms.map(item => <option key={item.id} value={item.id}>{item.name}{item.city ? ` · ${item.city}` : ""}</option>)}
    </select></label></div>}
    {flash && <p className={`cp-flash tone-${flash.tone}`} role="status">{flash.text}</p>}
    {data.alerts && <AlertBanner alerts={data.alerts.filter(alert => alert.gym_id === (gym?.id ?? current?.gym_id))} />}
    {current && <OrderStatus order={current} data={data} gym={gym} busy={busy} presenting={presenting} onRespond={respond} onSign={sign} onSubscribe={subscribe} />}

    <section className="cp-packages" aria-label="Pakete">
      {packages.map(item => <PackageCard key={item.id} item={item} current={current?.package_id === item.id && blocked}
        disabled={blocked || !gym} onRequest={() => openForm(item.id)} />)}
    </section>
    <p className="cp-fineprint">Preise in {packages[0]?.currency ?? "CHF"}, exkl. MWST. Der Endpreis steht nach der Begehung fest. {blocked ? "Eine neue Anfrage ist möglich, sobald die laufende abgeschlossen ist." : !gym ? "Anfragen können Inhaber und Manager eines Studios senden." : ""}</p>

    <div className="cp-grid">
      <Card title="So läuft es ab">
        <ol className="cp-flow">
          <li><b>Anfrage</b><span>Hier im Portal, mit Grösse der Fläche und Anzahl Geräte.</span></li>
          <li><b>Angebot</b><span>Festpreis von Gymora. Annehmen kann der Studio-Inhaber hier im Portal.</span></li>
          <li><b>Begehung</b><span>Unser Installationspartner legt vor Ort die Kamerapositionen fest.</span></li>
          <li><b>Montage</b><span>Kameras, Kabel, Switch und Edge-Rechner. Ihr stellt Strom und Internet.</span></li>
          <li><b>Einrichtung und Abnahme</b><span>Gymora richtet Zonen und Display ein. Nach einem Testtag geht ihr live.</span></li>
        </ol>
      </Card>
      <Card title="Datenschutz eingebaut">
        <ul className="cp-privacy">
          <li><EyeOff size={16} /><span>Keine Aufzeichnung. Die Bilder werden im Studio ausgewertet und nicht hochgeladen.</span></li>
          <li><Lock size={16} /><span>An Gymora gehen nur Gerätestatus und, mit Einwilligung, Wiederholungszahlen.</span></li>
          <li><ShieldCheck size={16} /><span>Keine Kameras in Umkleiden, Sanitär- und Pausenräumen. Das prüfen wir bei der Abnahme.</span></li>
          <li><SquareDashedMousePointer size={16} /><span>Hinweisschilder zum Ausdrucken findest du unter <Link href="/gym/zones">Zonen &amp; Kameras</Link>.</span></li>
        </ul>
      </Card>
    </div>

    <Card title="Geprüfte Kameras" flush>
      {data.models.filter(model => model.status === "approved").length ? <div className="ui-table-wrap"><table className="ui-table cp-models">
        <thead><tr><th>Hersteller</th><th>Modell</th><th>Eigenschaften</th><th>Hinweis</th></tr></thead>
        <tbody>{data.models.filter(model => model.status === "approved").map(model => <tr key={model.id}><td>{model.manufacturer}</td><td><b>{model.model}</b></td><td>{model.specs}</td><td>{model.notes}</td></tr>)}</tbody>
      </table></div> : <EmptyState icon={<Cctv size={22} />} title="Freigabeliste in Arbeit">Gymora testet die Kameras unseres Installationspartners mit der Erkennung. Kameras aus dem Paket sind immer geprüft.</EmptyState>}
      <p className="cp-models-note">Eigene Kameras? Geeignet sind Netzwerkkameras mit RTSP-Stream (H.264, mindestens 1080p) und PoE, die ohne Hersteller-Cloud laufen. Sprich uns vor dem Kauf an.</p>
    </Card>

    <RequestDrawer form={form} setForm={setForm} gyms={data.gyms} packages={packages} busy={busy} onSubmit={submit} files={data.phase2 ? files : null} setFiles={setFiles} />
  </div>;
}

function PackageCard({ item, current, disabled, onRequest }: { item: CameraPackage; current: boolean; disabled: boolean; onRequest: () => void }) {
  return <article className={`cp-package ${current ? "is-current" : ""}`}>
    <header><h2>{item.name}</h2>{current && <Badge tone="accent">Dein Paket</Badge>}</header>
    <p className="cp-tagline">{item.tagline}</p>
    <p className="cp-capacity"><Cctv size={15} />{item.cameras} Kameras · bis {item.max_devices} Geräte</p>
    <div className="cp-price"><b>{formatMoney(item.monthly_price, item.currency)}</b><span>pro Monat</span></div>
    <p className="cp-setup">+ {formatMoney(item.setup_price, item.currency)} einmalig für Hardware, Montage und Einrichtung{item.rent_monthly_price != null && <><br />oder {formatMoney(item.rent_monthly_price, item.currency)} pro Monat als Miete ({item.rent_months} Monate)</>}</p>
    <ul>{item.features.map(feature => <li key={feature}><Check size={15} />{feature}</li>)}</ul>
    <button type="button" className="ui-btn ui-btn-primary" disabled={disabled} onClick={onRequest}>Paket anfragen<ArrowRight size={16} /></button>
  </article>;
}

function OrderStatus({ order, data, gym, busy, presenting, onRespond, onSign, onSubscribe }: {
  order: CameraOrder; data: CameraData; gym: CameraGym | null; busy: boolean; presenting: boolean;
  onRespond: (order: CameraOrder, decision: "accept" | "decline" | "withdraw") => void; onSign: (order: CameraOrder, name: string) => void; onSubscribe: (order: CameraOrder) => void;
}) {
  const info = STATUS_INFO[order.status];
  const pack = data.packages.find(item => item.id === order.package_id);
  const index = stepIndex(order.status);
  const owner = Boolean(gym?.owner || data.admin);
  const history = data.events.filter(event => event.order_id === order.id && !event.internal);
  const acceptance = data.acceptances?.find(item => item.order_id === order.id) ?? null;
  const setupOpen = openSetupFee(order);
  const billingShown = data.phase2 && order.billing_status && (order.billing_status !== "none" || stepIndex(order.status) >= stepIndex("accepted"));
  return <Card className="cp-status" title={<span className="cp-status-title">Deine Anfrage: {pack?.name ?? order.package_id}<Badge tone={info.tone}>{info.label}</Badge>{billingShown && <BillingBadge status={order.billing_status} />}</span>}
    action={<small className="cp-muted">gesendet am {formatDate(order.created_at)}</small>}>
    {index >= 0 && <ol className="cp-steps" aria-label="Fortschritt">
      {ORDER_STEPS.map((step, position) => <li key={step} className={position < index ? "is-done" : position === index ? "is-current" : ""} aria-current={position === index ? "step" : undefined}>
        <i>{position < index ? <Check size={12} /> : position + 1}</i><span>{STEP_SHORT[step]}</span>
      </li>)}
    </ol>}
    <p className="cp-next">{data.phase2 && order.status === "installed" && acceptance && !acceptance.signed_at
      ? owner ? "Das Abnahmeprotokoll liegt vor. Bitte prüfen und unterschreiben; danach ist das Paket live." : "Das Abnahmeprotokoll liegt vor. Unterschreiben kann der Studio-Inhaber."
      : nextStep(order, owner)}</p>

    {order.status === "quoted" && <div className="cp-quote">
      <div><span>Einrichtung einmalig</span><b>{formatMoney(order.quote_setup, order.quote_currency)}</b></div>
      <div><span>Software pro Monat</span><b>{formatMoney(order.quote_monthly, order.quote_currency)}</b></div>
      {order.quote_note && <p>{order.quote_note}</p>}
      {owner && <div className="cp-actions">
        <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => onRespond(order, "accept")}><Check size={16} />Angebot annehmen</button>
        <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={() => onRespond(order, "decline")}>Ablehnen</button>
      </div>}
    </div>}

    {(order.site_visit_at || order.installation_at || order.installer_name) && <dl className="cp-dates">
      {order.site_visit_at && <><dt>Begehung</dt><dd>{formatDate(order.site_visit_at)}</dd></>}
      {order.installation_at && <><dt>Montage</dt><dd>{formatDate(order.installation_at)}</dd></>}
      {order.installer_name && <><dt>Installation</dt><dd>{order.installer_name}</dd></>}
    </dl>}

    {data.phase2 && owner && billingPossible(order) && <div className="cp-billing">
      <div><b>Monatliches Abo</b><span>{monthlyFee(order.quote_monthly, order.quote_currency, data.vat_percent)} {setupOpen != null && <>{setupFee(setupOpen, order.quote_currency, data.vat_percent)} </>}Bezahlt wird über die sichere Zahlungsseite von Stripe; Laufzeit gemäss Vertrag.</span></div>
      <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => onSubscribe(order)}><CreditCard size={16} />{order.billing_status === "pending" ? "Abo abschliessen (fortsetzen)" : "Abo abschliessen"}</button>
    </div>}
    {data.phase2 && order.billing_status === "past_due" && <p className="cp-flash tone-alert">Die letzte Zahlung ist fehlgeschlagen. Bitte Zahlungsmittel in der E-Mail von Stripe prüfen.</p>}

    {data.phase2 && (order.status === "installed" || (order.status === "live" && acceptance)) && <AcceptanceSign order={order} acceptance={acceptance} canSign={owner} busy={busy} onSign={name => onSign(order, name)} />}
    {data.phase2 && photosEditable(order.status) && <OrderPhotos orderId={order.id} presenting={presenting} />}

    {(order.status === "installed" || order.status === "live") && <div className="cp-actions">
      <Link className="ui-btn ui-btn-primary" href="/gym/zones"><SquareDashedMousePointer size={16} />Zonen &amp; Kameras öffnen</Link>
      <Link className="ui-btn ui-btn-ghost" href="/gym/display"><MonitorPlay size={16} />Eingangs-Display</Link>
    </div>}
    {(order.status === "requested" || order.status === "quoted") && <button type="button" className="pc-link is-danger cp-withdraw" disabled={busy} onClick={() => onRespond(order, "withdraw")}>Anfrage zurückziehen</button>}

    {history.length > 0 && <History events={history} />}
  </Card>;
}

function History({ events }: { events: OrderEvent[] }) {
  return <details className="cp-history"><summary>Verlauf ({events.length})</summary><ul>
    {[...events].reverse().map(event => <li key={event.id}>
      <time>{formatDate(event.created_at)}</time>
      <span>{event.kind === "status" && event.status ? STATUS_INFO[event.status]?.label ?? event.status : event.message}</span>
    </li>)}
  </ul></details>;
}

function RequestDrawer({ form, setForm, gyms, packages, busy, onSubmit, files, setFiles }: {
  form: Form | null; setForm: (form: Form | null) => void; gyms: CameraGym[]; packages: CameraPackage[]; busy: boolean; onSubmit: () => void;
  files: File[] | null; setFiles: (files: File[]) => void;
}) {
  const devices = Number(form?.device_count) || 0;
  const suggestion = useMemo(() => devices > 0 ? suggestPackage(packages, devices) : null, [devices, packages]);
  if (!form) return null;
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });
  const chosen = packages.find(item => item.id === form.package_id);
  const valid = form.gym_id && chosen && devices >= 1 && devices <= 500 && form.contact_name.trim().length >= 2 && /^[+0-9 ()/.-]{5,40}$/.test(form.contact_phone.trim());
  return <Drawer open title="Kamera-Paket anfragen" subtitle="Unverbindlich. Gymora meldet sich mit einem Festpreis-Angebot." onClose={() => setForm(null)}
    footer={<div className="zx-form-actions"><button type="button" className="ui-btn ui-btn-primary" disabled={!valid || busy} onClick={onSubmit}><Wrench size={16} />{busy ? (files?.length ? "Wird gesendet, Fotos laden hoch…" : "Wird gesendet…") : "Anfrage senden"}</button><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setForm(null)}>Abbrechen</button></div>}>
    <form className="zx-form cp-form" onSubmit={event => { event.preventDefault(); if (valid) onSubmit(); }}>
      {gyms.length > 1 && <label>Studio<select value={form.gym_id} onChange={event => set("gym_id", event.target.value)}>{gyms.map(gym => <option key={gym.id} value={gym.id}>{gym.name}</option>)}</select></label>}
      <label>Paket<select value={form.package_id} onChange={event => set("package_id", event.target.value)}>{packages.map(item => <option key={item.id} value={item.id}>{item.name}: {item.cameras} Kameras, bis {item.max_devices} Geräte</option>)}</select></label>
      <div className="cp-form-row">
        <label>Geräte mit Ampel<input inputMode="numeric" required value={form.device_count} onChange={event => set("device_count", event.target.value.replace(/\D/g, ""))} placeholder="z. B. 18" /></label>
        <label>Trainingsfläche (m²)<input inputMode="numeric" value={form.floor_area_m2} onChange={event => set("floor_area_m2", event.target.value.replace(/\D/g, ""))} placeholder="z. B. 600" /></label>
        <label>Deckenhöhe (m)<input inputMode="decimal" value={form.ceiling_height_m} onChange={event => set("ceiling_height_m", event.target.value.replace(/[^0-9.,]/g, ""))} placeholder="z. B. 3,2" /></label>
      </div>
      {suggestion && chosen && suggestion.id !== chosen.id && <p className="cp-suggest">Für {devices} Geräte passt <b>{suggestion.name}</b> (bis {suggestion.max_devices} Geräte). <button type="button" className="pc-link" onClick={() => set("package_id", suggestion.id)}>Übernehmen</button></p>}
      <fieldset><legend>Vor Ort</legend>
        <label className="cp-check"><input type="checkbox" checked={form.network_ready} onChange={event => set("network_ready", event.target.checked)} />Internet und Netzwerkschrank sind vorhanden</label>
        <label className="cp-check"><input type="checkbox" checked={form.display_wanted} onChange={event => set("display_wanted", event.target.checked)} />Eingangs-Display (TV) gewünscht</label>
        <label className="cp-check"><input type="checkbox" checked={form.pose_wanted} onChange={event => set("pose_wanted", event.target.checked)} />Wiederholungszähler für Kraftgeräte gewünscht</label>
      </fieldset>
      <label>Wunschzeitraum<input value={form.preferred_period} maxLength={100} onChange={event => set("preferred_period", event.target.value)} placeholder="z. B. Februar, vormittags" /></label>
      <div className="cp-form-row is-two">
        <label>Ansprechperson<input required value={form.contact_name} maxLength={120} onChange={event => set("contact_name", event.target.value)} autoComplete="name" /></label>
        <label>Telefon<input required type="tel" value={form.contact_phone} maxLength={40} onChange={event => set("contact_phone", event.target.value)} autoComplete="tel" placeholder="+41 …" /></label>
      </div>
      <label>Nachricht (optional)<textarea rows={3} value={form.message} maxLength={2000} onChange={event => set("message", event.target.value)} placeholder="Besonderheiten der Fläche, Bereiche, Fragen" /></label>
      {files && <fieldset><legend>Fotos (optional)</legend><PhotoPicker files={files} onChange={setFiles} /></fieldset>}
    </form>
  </Drawer>;
}

