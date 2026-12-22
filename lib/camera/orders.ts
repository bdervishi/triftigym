import type { Tone } from "@/lib/portal/status";
import { CH_VAT_PERCENT } from "@/lib/camera/vat";

export const ORDER_STATUSES = ["requested", "quoted", "accepted", "site_visit", "installation", "installed", "live", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const OPEN_STATUSES: OrderStatus[] = ["requested", "quoted", "accepted", "site_visit", "installation", "installed"];
/** Steps a studio sees, in order. "cancelled" is not a step but an end state. */
export const ORDER_STEPS: OrderStatus[] = ["requested", "quoted", "accepted", "site_visit", "installation", "installed", "live"];

export const STATUS_INFO: Record<OrderStatus, { label: string; tone: Tone }> = {
  requested: { label: "Anfrage eingegangen", tone: "info" },
  quoted: { label: "Angebot versendet", tone: "warn" },
  accepted: { label: "Angebot angenommen", tone: "accent" },
  site_visit: { label: "Begehung geplant", tone: "accent" },
  installation: { label: "Montage geplant", tone: "accent" },
  installed: { label: "Installiert", tone: "good" },
  live: { label: "Live", tone: "good" },
  cancelled: { label: "Abgebrochen", tone: "neutral" },
};

export type CameraPackage = {
  id: string; name: string; tagline: string; cameras: number; max_devices: number; features: string[];
  setup_price: number; monthly_price: number; rent_monthly_price: number | null; rent_months: number; currency: string; sort: number; active: boolean;
};
export type CameraModel = { id: string; manufacturer: string; model: string; specs: string; notes: string; status: "testing" | "approved" | "retired" };
export type CameraOrder = {
  id: string; gym_id: string; package_id: string; status: OrderStatus; device_count: number; floor_area_m2: number | null; ceiling_height_m: number | null;
  network_ready: boolean; display_wanted: boolean; pose_wanted: boolean; preferred_period: string; contact_name: string; contact_phone: string; message: string;
  quote_setup: number | null; quote_monthly: number | null; quote_currency: string; quote_note: string; quoted_at: string | null; accepted_at: string | null;
  installer_name: string; site_visit_at: string | null; installation_at: string | null; live_at: string | null; created_at: string; updated_at: string;
  gym?: { name: string; city: string | null } | null;
  // Phase 2 (migration 0021); absent while it is not applied.
  installer_id?: string | null; billing_status?: BillingStatus;
  // Setup fee paid (migration 0032); undefined while it is not applied, null while the fee is open.
  setup_paid_at?: string | null; setup_paid_via?: "stripe" | "separate" | null;
  site?: { address: string; postal_code: string; city: string } | null;
};
export type BillingStatus = "none" | "pending" | "active" | "past_due" | "cancelled";
export type Installer = { id: string; name: string; contact_email: string; phone: string; active: boolean; members: { user_id: string; email: string; name: string | null }[] };
export type AcceptanceCheck = { camera: string; stream_stable: boolean; zones_visible: boolean; no_taboo_zones: boolean; worker_online: boolean; display_ok: boolean | null };
export type Acceptance = { order_id: string; checks: AcceptanceCheck[]; notes: string; prepared_at: string; signed_name: string | null; signed_at: string | null };
export type CameraAlert = { id: string; gym_id: string; camera_id: string; camera_name: string; gym_name: string; started_at: string; resolved_at: string | null; email_sent: boolean };
export type OrderPhoto = { id: string; path: string; url: string | null; created_at: string };
export type OrderEvent = { id: string; order_id: string; kind: "status" | "note"; status: OrderStatus | null; message: string; internal: boolean; created_at: string };
export type CameraGym = { id: string; name: string; city: string | null; owner: boolean };
export type CameraData = {
  available: boolean; admin: boolean; packages: CameraPackage[]; models: CameraModel[]; orders: CameraOrder[]; events: OrderEvent[]; gyms: CameraGym[];
  /** Migration 0021 applied: installers, photos, acceptance protocol, billing, alerts. */
  phase2?: boolean; installer?: boolean; installers?: Installer[]; acceptances?: Acceptance[]; alerts?: CameraAlert[]; photo_counts?: Record<string, number>;
  /** Swiss VAT added to the monthly fee at checkout, null when none is charged (STRIPE_CAMERA_TAX_MODE=none). */
  vat_percent?: number | null;
};

export const BILLING_INFO: Record<BillingStatus, { label: string; tone: Tone }> = {
  none: { label: "Kein Abo", tone: "neutral" },
  pending: { label: "Abo offen", tone: "warn" },
  active: { label: "Abo aktiv", tone: "good" },
  past_due: { label: "Zahlung offen", tone: "alert" },
  cancelled: { label: "Abo beendet", tone: "neutral" },
};

/** Checks per camera in the acceptance protocol. display_ok may be empty when no display was ordered. */
export const CHECK_LABELS: { key: Exclude<keyof AcceptanceCheck, "camera">; label: string }[] = [
  { key: "stream_stable", label: "Stream stabil" },
  { key: "zones_visible", label: "Alle Zonen im Bild" },
  { key: "no_taboo_zones", label: "Keine Tabuzonen im Bild" },
  { key: "worker_online", label: "Worker online" },
  { key: "display_ok", label: "Display funktioniert" },
];
export const MAX_PHOTOS = 10;
/** Photos can be added or removed by the studio while the order is still being quoted. */
export const photosEditable = (status: OrderStatus) => status === "requested" || status === "quoted";
export const billingPossible = (order: Pick<CameraOrder, "status" | "billing_status" | "quote_monthly">) =>
  ["accepted", "site_visit", "installation", "installed", "live"].includes(order.status) && !["active", "past_due"].includes(order.billing_status ?? "none") && (order.quote_monthly ?? 0) > 0;

export function checksPassed(acceptance: Pick<Acceptance, "checks">, displayWanted: boolean) {
  return acceptance.checks.length > 0 && acceptance.checks.every(check =>
    check.stream_stable && check.zones_visible && check.no_taboo_zones && check.worker_online && (displayWanted ? check.display_ok === true : check.display_ok !== false));
}

export function isOpen(order: Pick<CameraOrder, "status">) { return OPEN_STATUSES.includes(order.status); }

/** Progress through ORDER_STEPS: index of the current step, -1 for a cancelled order. */
export function stepIndex(status: OrderStatus) { return ORDER_STEPS.indexOf(status); }

function day(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : ` am ${date.toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "long" })}, ${date.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })} Uhr`;
}

/** What happens next, written for the studio. */
export function nextStep(order: Pick<CameraOrder, "status" | "site_visit_at" | "installation_at">, canDecide: boolean) {
  switch (order.status) {
    case "requested": return "Gymora prüft deine Angaben und meldet sich mit einem Angebot.";
    case "quoted": return canDecide ? "Bitte prüfe das Angebot und nimm es an oder lehne es ab." : "Das Angebot liegt vor. Annehmen kann es der Studio-Inhaber.";
    case "accepted": return "Gymora plant mit dem Installationspartner den Termin für die Begehung.";
    case "site_visit": return `Der Installationspartner kommt zur Begehung${day(order.site_visit_at)} und legt die Kamerapositionen fest.`;
    case "installation": return `Montage${day(order.installation_at) || " wird geplant"}. Bitte Strom und Internetanschluss am Montageort bereitstellen.`;
    case "installed": return "Die Kameras hängen. Gymora richtet Zonen und Worker ein, danach folgt die Abnahme.";
    case "live": return "Alles eingerichtet. Geräte und Zonen verwaltest du unter „Zonen & Kameras“.";
    case "cancelled": return "Diese Anfrage ist abgeschlossen. Du kannst jederzeit eine neue senden.";
  }
}

/** Package that fits a studio's device count (smallest that covers it, else the largest). */
export function suggestPackage(packages: CameraPackage[], devices: number) {
  const sorted = [...packages].filter(item => item.active).sort((a, b) => a.max_devices - b.max_devices);
  return sorted.find(item => item.max_devices >= devices) ?? sorted.at(-1) ?? null;
}

/** Setup fee that the next checkout charges; null when it is paid, zero or migration 0032 is missing. */
export const openSetupFee = (order: Pick<CameraOrder, "quote_setup" | "setup_paid_at">) =>
  order.setup_paid_at === null && Number(order.quote_setup ?? 0) > 0 ? Number(order.quote_setup) : null;

export const ERROR_TEXT: Record<string, string> = {
  setup_paid_by_stripe: "Die Einrichtung wurde über Stripe bezahlt und lässt sich hier nicht ändern.",
  setup_fee_not_installed: "Die Datenbank-Migration 0032 fehlt noch in Supabase.",
  order_open: "Für dieses Studio läuft bereits eine Anfrage.",
  package_not_found: "Dieses Paket ist nicht mehr verfügbar.",
  forbidden: "Keine Berechtigung für dieses Studio.",
  owner_required: "Ein Angebot annehmen oder ablehnen kann nur der Studio-Inhaber.",
  not_quoted: "Zu dieser Anfrage gibt es kein offenes Angebot.",
  not_withdrawable: "Die Anfrage ist schon angenommen und lässt sich hier nicht mehr zurückziehen. Bitte melde dich bei Gymora.",
  not_found: "Anfrage nicht gefunden.",
  quote_incomplete: "Für ein Angebot braucht es Einrichtungs- und Monatspreis.",
  duplicate_model: "Diese Kamera steht schon in der Liste.",
  camera_not_installed: "Die Datenbank-Migration 0020 fehlt noch in Supabase.",
  phase2_not_installed: "Die Datenbank-Migration 0021 fehlt noch in Supabase.",
  invalid_status: "Dieser Schritt passt nicht zum aktuellen Stand des Auftrags.",
  not_installed: "Das Abnahmeprotokoll gibt es erst, wenn die Kameras montiert sind.",
  already_signed: "Das Abnahmeprotokoll ist bereits unterschrieben.",
  acceptance_missing: "Das Abnahmeprotokoll ist noch nicht vorbereitet.",
  checks_open: "Es sind noch nicht alle Prüfpunkte erfüllt.",
  invalid_name: "Bitte mit deinem vollen Namen unterschreiben.",
  invalid_checks: "Bitte jede Kamera benennen und alle Prüfpunkte setzen.",
  photos_locked: "Fotos lassen sich nur ändern, solange das Angebot offen ist.",
  photo_limit: "Höchstens 10 Fotos pro Anfrage.",
  photo_upload_failed: "Das Foto konnte nicht hochgeladen werden.",
  not_accepted: "Das Abo lässt sich erst nach angenommenem Angebot abschliessen.",
  billing_active: "Das Abo ist bereits aktiv.",
  no_monthly_price: "Für dieses Angebot gibt es keinen Monatspreis.",
  billing_not_configured: "Die Zahlung ist noch nicht eingerichtet. Bitte melde dich bei Gymora.",
  account_not_found: "Zu dieser E-Mail-Adresse gibt es kein Konto. Die Person muss sich zuerst registrieren.",
  already_linked: "Dieses Konto ist schon verknüpft.",
  invalid_payload: "Bitte die markierten Angaben prüfen.",
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Sitzung abgelaufen. Bitte neu anmelden.",
};

const iso = (days: number, hour = 9) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, 0, 0, 0); return date.toISOString(); };

/** Sample data for the admin presentation mode. Prices match the seeded placeholders of migration 0020. */
export function demoCameraData(): CameraData {
  const packages: CameraPackage[] = [
    { id: "starter", name: "Starter", tagline: "Kleines Studio oder ein Bereich, zum Beispiel Cardio", cameras: 2, max_devices: 12, features: ["2 Kameras mit Montage und Verkabelung", "Mini-PC als Edge-Rechner, 4-Port-PoE-Switch", "Live Floor, Geräte-Ampel und Auslastung", "Hinweisschilder zum Ausdrucken", "Support per E-Mail, nächster Werktag"], setup_price: 1990, monthly_price: 79, rent_monthly_price: 145, rent_months: 36, currency: "CHF", sort: 10, active: true },
    { id: "standard", name: "Standard", tagline: "Mittleres Studio mit Kraft- und Cardiobereich", cameras: 4, max_devices: 25, features: ["4 Kameras mit Montage und Verkabelung", "Mini-PC als Edge-Rechner, 8-Port-PoE-Switch", "Eingangs-Display (TV) inklusive", "Live Floor, Geräte-Ampel und Auslastung", "Hinweisschilder zum Ausdrucken", "Support per E-Mail, nächster Werktag"], setup_price: 3990, monthly_price: 149, rent_monthly_price: 279, rent_months: 36, currency: "CHF", sort: 20, active: true },
    { id: "pro", name: "Pro", tagline: "Grosses Studio, ganze Trainingsfläche", cameras: 8, max_devices: 50, features: ["Bis 8 Kameras mit Montage und Verkabelung", "Edge-Rechner mit KI-Beschleuniger, 16-Port-PoE-Switch", "Eingangs-Display (TV) inklusive", "Wiederholungszähler, je Gerät kalibriert", "Live Floor, Geräte-Ampel und Auslastung", "Telefon-Support, Reaktion in 4 Stunden an Werktagen"], setup_price: 7490, monthly_price: 279, rent_monthly_price: 529, rent_months: 36, currency: "CHF", sort: 30, active: true },
  ];
  const models: CameraModel[] = [
    { id: "demo-model-1", manufacturer: "Beispiel", model: "Dome 4 MP", specs: "4 MP, 103°, PoE, RTSP, ONVIF", notes: "Standardmodell für Deckenmontage", status: "approved" },
    { id: "demo-model-2", manufacturer: "Beispiel", model: "Bullet 4 MP Weitwinkel", specs: "4 MP, 110°, PoE, RTSP, ONVIF", notes: "Für lange Hallen, Wandmontage", status: "approved" },
    { id: "demo-model-3", manufacturer: "Beispiel", model: "Turret 8 MP", specs: "8 MP, 108°, PoE, RTSP", notes: "Im Test: Stream-Stabilität prüfen", status: "testing" },
  ];
  const base = { network_ready: true, display_wanted: true, pose_wanted: false, message: "", quote_currency: "CHF", quote_note: "", quoted_at: null, accepted_at: null, installer_name: "", installer_id: null, billing_status: "none" as BillingStatus, setup_paid_at: null as string | null, setup_paid_via: null as CameraOrder["setup_paid_via"], site_visit_at: null, installation_at: null, live_at: null };
  const site = (address: string, postal_code: string, city: string) => ({ address, postal_code, city });
  const orders: CameraOrder[] = [
    { ...base, id: "demo-order-1", gym_id: "demo-gym-1", package_id: "standard", status: "installed", device_count: 22, floor_area_m2: 780, ceiling_height_m: 3.4, preferred_period: "Februar", contact_name: "Lea Brunner", contact_phone: "+41 79 555 01 01", quote_setup: 3990, quote_monthly: 149, quote_note: "Inklusive Display im Eingang", quoted_at: iso(-16), accepted_at: iso(-13), installer_name: "Montage Partner AG", installer_id: "demo-installer-1", site_visit_at: iso(-8, 10), installation_at: iso(-1, 8), created_at: iso(-19), updated_at: iso(-1), gym: { name: "Atlas Fitness Zürich", city: "Zürich" }, site: site("Hardstrasse 201", "8005", "Zürich") },
    { ...base, id: "demo-order-2", gym_id: "demo-gym-2", package_id: "starter", status: "requested", device_count: 9, floor_area_m2: 260, ceiling_height_m: 2.9, network_ready: false, display_wanted: false, preferred_period: "So bald wie möglich", contact_name: "Marco Keller", contact_phone: "+41 78 555 02 02", message: "Nur der Cardiobereich", quote_setup: null, quote_monthly: null, created_at: iso(-1), updated_at: iso(-1), gym: { name: "Pulse Studio Bern", city: "Bern" }, site: site("Spitalgasse 4", "3011", "Bern") },
    { ...base, id: "demo-order-3", gym_id: "demo-gym-3", package_id: "pro", status: "quoted", device_count: 41, floor_area_m2: 1450, ceiling_height_m: 4.2, pose_wanted: true, preferred_period: "März", contact_name: "Sara Meier", contact_phone: "+41 76 555 03 03", quote_setup: 7890, quote_monthly: 279, quote_note: "Eine Zusatzkamera für den Freihantelbereich", quoted_at: iso(-2), installer_name: "Montage Partner AG", installer_id: "demo-installer-1", created_at: iso(-5), updated_at: iso(-2), gym: { name: "Kraftwerk Basel", city: "Basel" }, site: site("Dreispitzstrasse 9", "4053", "Basel") },
    { ...base, id: "demo-order-4", gym_id: "demo-gym-4", package_id: "standard", status: "live", device_count: 18, floor_area_m2: 640, ceiling_height_m: 3.1, preferred_period: "", contact_name: "Nina Graf", contact_phone: "+41 79 555 04 04", quote_setup: 3990, quote_monthly: 149, quoted_at: iso(-60), accepted_at: iso(-55), installer_name: "Montage Partner AG", installer_id: "demo-installer-1", billing_status: "active", setup_paid_at: iso(-50), setup_paid_via: "stripe", site_visit_at: iso(-48), installation_at: iso(-40), live_at: iso(-35), created_at: iso(-64), updated_at: iso(-35), gym: { name: "Move Luzern", city: "Luzern" }, site: site("Tribschenstrasse 61", "6005", "Luzern") },
  ];
  const events: OrderEvent[] = [
    { id: "e1", order_id: "demo-order-1", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-19) },
    { id: "e2", order_id: "demo-order-1", kind: "status", status: "quoted", message: "", internal: false, created_at: iso(-16) },
    { id: "e3", order_id: "demo-order-1", kind: "note", status: null, message: "Angebot passt, bitte Begehung im Februar.", internal: false, created_at: iso(-13) },
    { id: "e4", order_id: "demo-order-1", kind: "status", status: "accepted", message: "", internal: false, created_at: iso(-13) },
    { id: "e5", order_id: "demo-order-1", kind: "note", status: null, message: "Installateur hat Termin bestätigt.", internal: true, created_at: iso(-11) },
    { id: "e6", order_id: "demo-order-1", kind: "status", status: "site_visit", message: "", internal: false, created_at: iso(-10) },
    { id: "e6b", order_id: "demo-order-1", kind: "note", status: null, message: "Begehung erledigt: Kabelweg über die Decke, 4 Positionen markiert.", internal: false, created_at: iso(-8, 12) },
    { id: "e6c", order_id: "demo-order-1", kind: "status", status: "installation", message: "", internal: false, created_at: iso(-7) },
    { id: "e6d", order_id: "demo-order-1", kind: "note", status: null, message: "Montage erledigt", internal: false, created_at: iso(-1, 15) },
    { id: "e6e", order_id: "demo-order-1", kind: "status", status: "installed", message: "", internal: false, created_at: iso(-1, 15) },
    { id: "e7", order_id: "demo-order-2", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-1) },
    { id: "e8", order_id: "demo-order-3", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-5) },
    { id: "e9", order_id: "demo-order-3", kind: "status", status: "quoted", message: "", internal: false, created_at: iso(-2) },
  ];
  const gyms: CameraGym[] = [{ id: "demo-gym-1", name: "Atlas Fitness Zürich", city: "Zürich", owner: true }];
  const installers: Installer[] = [
    { id: "demo-installer-1", name: "Montage Partner AG", contact_email: "auftrag@montage-partner.example", phone: "+41 44 555 10 10", active: true, members: [{ user_id: "demo-user-9", email: "techniker@montage-partner.example", name: "Reto Huber" }] },
  ];
  const check = (camera: string, ok = true): AcceptanceCheck => ({ camera, stream_stable: true, zones_visible: ok, no_taboo_zones: true, worker_online: true, display_ok: true });
  const acceptances: Acceptance[] = [
    { order_id: "demo-order-1", checks: [check("Kraft vorne"), check("Kraft hinten"), check("Cardio"), check("Freihantel")], notes: "Alle vier Kameras geprüft, Display im Eingang zeigt die Ampel.", prepared_at: iso(-1, 16), signed_name: null, signed_at: null },
  ];
  const alerts: CameraAlert[] = [
    { id: "demo-alert-1", gym_id: "demo-gym-4", camera_id: "demo-cam-7", camera_name: "Freihantel", gym_name: "Move Luzern", started_at: iso(0, 7), resolved_at: null, email_sent: true },
    { id: "demo-alert-2", gym_id: "demo-gym-4", camera_id: "demo-cam-6", camera_name: "Cardio", gym_name: "Move Luzern", started_at: iso(-3, 6), resolved_at: iso(-3, 8), email_sent: true },
  ];
  return { available: true, admin: true, packages, models, orders, events, gyms, phase2: true, installer: false, installers, acceptances, alerts, photo_counts: { "demo-order-2": 3 }, vat_percent: CH_VAT_PERCENT };
}

/** Sketch pictures for the presentation mode (no real studio photos in demo data). */
export function demoPhotos(orderId: string): OrderPhoto[] {
  if (orderId !== "demo-order-2") return [];
  const sketch = (label: string, hue: number) => "data:image/svg+xml;utf8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="hsl(${hue} 30% 88%)"/><rect x="0" y="170" width="320" height="70" fill="hsl(${hue} 20% 72%)"/><rect x="40" y="110" width="70" height="60" rx="6" fill="hsl(${hue} 25% 45%)"/><rect x="150" y="95" width="50" height="75" rx="6" fill="hsl(${hue} 25% 40%)"/><rect x="230" y="120" width="60" height="50" rx="6" fill="hsl(${hue} 25% 50%)"/><circle cx="292" cy="26" r="9" fill="#333"/><text x="16" y="30" font-family="sans-serif" font-size="18" fill="#333">${label}</text></svg>`);
  return [
    { id: "demo-photo-1", path: "demo/eingang.jpg", url: sketch("Eingang", 205), created_at: iso(-1) },
    { id: "demo-photo-2", path: "demo/cardio.jpg", url: sketch("Cardiobereich", 150), created_at: iso(-1) },
    { id: "demo-photo-3", path: "demo/decke.jpg", url: sketch("Decke und Kabelkanal", 30), created_at: iso(-1) },
  ];
}
