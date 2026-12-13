import type { Tone } from "@/lib/portal/status";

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
};
export type OrderEvent = { id: string; order_id: string; kind: "status" | "note"; status: OrderStatus | null; message: string; internal: boolean; created_at: string };
export type CameraGym = { id: string; name: string; city: string | null; owner: boolean };
export type CameraData = {
  available: boolean; admin: boolean; packages: CameraPackage[]; models: CameraModel[]; orders: CameraOrder[]; events: OrderEvent[]; gyms: CameraGym[];
};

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

export const ERROR_TEXT: Record<string, string> = {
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
  const base = { network_ready: true, display_wanted: true, pose_wanted: false, message: "", quote_currency: "CHF", quote_note: "", quoted_at: null, accepted_at: null, installer_name: "", site_visit_at: null, installation_at: null, live_at: null };
  const orders: CameraOrder[] = [
    { ...base, id: "demo-order-1", gym_id: "demo-gym-1", package_id: "standard", status: "site_visit", device_count: 22, floor_area_m2: 780, ceiling_height_m: 3.4, preferred_period: "Februar", contact_name: "Lea Brunner", contact_phone: "+41 79 555 01 01", quote_setup: 3990, quote_monthly: 149, quote_note: "Inklusive Display im Eingang", quoted_at: iso(-9), accepted_at: iso(-6), installer_name: "Installationspartner", site_visit_at: iso(3, 10), created_at: iso(-12), updated_at: iso(-2), gym: { name: "Atlas Fitness Zürich", city: "Zürich" } },
    { ...base, id: "demo-order-2", gym_id: "demo-gym-2", package_id: "starter", status: "requested", device_count: 9, floor_area_m2: 260, ceiling_height_m: 2.9, network_ready: false, display_wanted: false, preferred_period: "So bald wie möglich", contact_name: "Marco Keller", contact_phone: "+41 78 555 02 02", message: "Nur der Cardiobereich", quote_setup: null, quote_monthly: null, created_at: iso(-1), updated_at: iso(-1), gym: { name: "Pulse Studio Bern", city: "Bern" } },
    { ...base, id: "demo-order-3", gym_id: "demo-gym-3", package_id: "pro", status: "quoted", device_count: 41, floor_area_m2: 1450, ceiling_height_m: 4.2, pose_wanted: true, preferred_period: "März", contact_name: "Sara Meier", contact_phone: "+41 76 555 03 03", quote_setup: 7890, quote_monthly: 279, quote_note: "Eine Zusatzkamera für den Freihantelbereich", quoted_at: iso(-2), installer_name: "Installationspartner", created_at: iso(-5), updated_at: iso(-2), gym: { name: "Kraftwerk Basel", city: "Basel" } },
    { ...base, id: "demo-order-4", gym_id: "demo-gym-4", package_id: "standard", status: "live", device_count: 18, floor_area_m2: 640, ceiling_height_m: 3.1, preferred_period: "", contact_name: "Nina Graf", contact_phone: "+41 79 555 04 04", quote_setup: 3990, quote_monthly: 149, quoted_at: iso(-60), accepted_at: iso(-55), installer_name: "Installationspartner", site_visit_at: iso(-48), installation_at: iso(-40), live_at: iso(-35), created_at: iso(-64), updated_at: iso(-35), gym: { name: "Move Luzern", city: "Luzern" } },
  ];
  const events: OrderEvent[] = [
    { id: "e1", order_id: "demo-order-1", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-12) },
    { id: "e2", order_id: "demo-order-1", kind: "status", status: "quoted", message: "", internal: false, created_at: iso(-9) },
    { id: "e3", order_id: "demo-order-1", kind: "note", status: null, message: "Angebot passt, bitte Begehung im Februar.", internal: false, created_at: iso(-6) },
    { id: "e4", order_id: "demo-order-1", kind: "status", status: "accepted", message: "", internal: false, created_at: iso(-6) },
    { id: "e5", order_id: "demo-order-1", kind: "note", status: null, message: "Installateur hat Termin bestätigt.", internal: true, created_at: iso(-3) },
    { id: "e6", order_id: "demo-order-1", kind: "status", status: "site_visit", message: "", internal: false, created_at: iso(-2) },
    { id: "e7", order_id: "demo-order-2", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-1) },
    { id: "e8", order_id: "demo-order-3", kind: "status", status: "requested", message: "", internal: false, created_at: iso(-5) },
    { id: "e9", order_id: "demo-order-3", kind: "status", status: "quoted", message: "", internal: false, created_at: iso(-2) },
  ];
  const gyms: CameraGym[] = [{ id: "demo-gym-1", name: "Atlas Fitness Zürich", city: "Zürich", owner: true }];
  return { available: true, admin: true, packages, models, orders, events, gyms };
}
