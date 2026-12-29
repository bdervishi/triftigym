// What the dashboards show: one object, the figure at its side and the one thing that needs somebody.
import { nextDeduction, walletBalance, type RewardWallet } from "@/lib/portal/wallet";
import { readPath } from "@/lib/portal/format";
import type { AcceptanceCheck, CameraData, CameraOrder } from "@/lib/camera/orders";

type Row = Record<string, unknown>;
export type Attention = { title: string; text?: string; label: string; href: string; external?: boolean };

const CURRENT = ["active", "trialing", "past_due", "paused"];
export const hasMembership = (membership: Row | null) => Boolean(membership && CURRENT.includes(String(membership.status)));
const localMonth = (value: unknown) => { const date = new Date(String(value)); return Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${date.getMonth()}`; };

/* ---------- member: one plate per training ---------- */
export const MAX_PLATES = 31;
export function trainingsThisMonth(checkins: Row[], now = new Date()): number {
  const month = localMonth(now);
  return checkins.filter(row => row.status === "checked_out" && localMonth(row.checked_in_at) === month).length;
}

export type Bill = { kind: "next"; amount: number; price: number; currency: string; date: string } | { kind: "balance"; amount: number; currency: string } | null;
/** The next invoice after the wallet's deduction; without a renewal only the open balance. */
export function memberBill(membership: Row | null, wallet: RewardWallet | null | undefined): Bill {
  if (wallet?.membership?.renews_at) {
    const { price, currency, renews_at } = wallet.membership;
    return { kind: "next", amount: Math.max(0, Math.round((Number(price) - (nextDeduction(wallet)?.amount ?? 0)) * 100) / 100), price: Number(price), currency, date: renews_at };
  }
  const currency = String(readPath(membership ?? {}, "membership_plans.currency") ?? wallet?.membership?.currency ?? "CHF");
  const open = wallet ? walletBalance(wallet, currency) : 0;
  return open > 0 ? { kind: "balance", amount: open, currency } : null;
}

export function memberAttention(membership: Row | null, open: Row | undefined, startedAt: string): Attention | null {
  if (open) return { title: `Dein Training läuft seit ${startedAt}`, text: "Scanne beim Gehen den QR-Code am Empfang. Ohne Check-out zählt das Training nicht.", label: "Training beenden", href: "/member/activity" };
  if (membership?.status === "past_due") return { title: "Deine Zahlung hat nicht geklappt", text: "Prüfe deine Karte, damit dein Abo weiterläuft.", label: "Zahlung prüfen", href: "/member/profile" };
  return null;
}

/* ---------- gym ---------- */
export type GymAttention = Attention & { object: "kamera" | "tablet"; tag: string };
export function gymAttention(checkins: Row[], camera: CameraData | null, when: (iso: string) => string): GymAttention | null {
  const own = new Set((camera?.gyms ?? []).filter(gym => gym.owner).map(gym => gym.id));
  const alert = camera?.alerts?.find(item => !item.resolved_at && own.has(item.gym_id));
  if (alert) return { object: "kamera", tag: "meldet nichts", title: `Kamera «${alert.camera_name}» meldet nichts`, text: `Seit ${when(alert.started_at)}. Prüfe Strom und Netzwerk am Kamera-Rechner.`, label: "Kamera ansehen", href: "/gym/zones" };
  const orders = (camera?.orders ?? []).filter(order => own.has(order.gym_id));
  if (orders.some(order => order.billing_status === "past_due" && order.status !== "cancelled")) return { object: "kamera", tag: "Zahlung offen", title: "Die Zahlung fürs Kamera-Paket ist offen", label: "Zahlung ansehen", href: "/gym/kameras" };
  const unsigned = orders.find(order => order.status === "installed" && camera?.acceptances?.some(item => item.order_id === order.id && !item.signed_at && item.checks.length > 0 && item.checks.every(checkDone)));
  if (unsigned) return { object: "kamera", tag: "Abnahme offen", title: "Deine Kameras sind montiert", text: "Unterschreibe die Abnahme, dann geht Live Floor in Betrieb.", label: "Abnahme unterschreiben", href: "/gym/kameras" };
  if (orders.some(order => order.status === "quoted")) return { object: "kamera", tag: "Angebot offen", title: "Dein Kamera-Angebot ist da", text: "Schau es dir an und entscheide, ob es passt.", label: "Angebot ansehen", href: "/gym/kameras" };
  if (!checkins.length) return { object: "tablet", tag: "QR-Code", title: "In den letzten 30 Tagen war niemand da", text: "Steht der QR-Code am Empfang? Ohne ihn kann niemand einchecken.", label: "QR-Code anzeigen", href: "/gym/qr" };
  return null;
}

/** The hour with the most check-ins, or null while there are too few to say. */
export function busiestHour(checkins: Row[], minimum = 10): number | null {
  if (checkins.length < minimum) return null;
  const hours = new Array<number>(24).fill(0);
  for (const row of checkins) { const hour = new Date(String(row.checked_in_at)).getHours(); if (hour >= 0) hours[hour] += 1; }
  return hours.indexOf(Math.max(...hours));
}

/* ---------- admin: houses grow with the visits ---------- */
export const MAX_STOREYS = 6;
const UNITS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
export type House = { id: string; name: string; city: string; visits: number; storeys: number };
export function street(gyms: Row[], checkins: Row[]): { unit: number; houses: House[] } {
  const visits = new Map<string, number>();
  for (const row of checkins) visits.set(String(row.gym_id), (visits.get(String(row.gym_id)) ?? 0) + 1);
  const approved = gyms.filter(row => row.status === "approved").map(row => ({ id: String(row.id), name: String(row.name), city: String(row.city ?? ""), visits: visits.get(String(row.id)) ?? 0 }));
  const most = Math.max(0, ...approved.map(row => row.visits));
  const unit = UNITS.find(value => Math.ceil(most / value) <= MAX_STOREYS) ?? Math.ceil(most / MAX_STOREYS);
  return { unit, houses: approved.map(row => ({ ...row, storeys: Math.max(1, Math.ceil(row.visits / unit)) })).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, "de")) };
}

export type AdminAttention = Attention & { kind: "billing" | "camera" | "fraud" | "application" | "order"; short: string };
/** Everything open, the most urgent first. */
export function adminAttention(data: { billingProblems?: Row[]; openFraud: number; applications: Row[] }, camera: CameraData | null): AdminAttention[] {
  const list: AdminAttention[] = [];
  const billing = data.billingProblems ?? [];
  if (billing.length) list.push({
    kind: "billing", short: billing.length === 1 ? "1 Abo bei Stripe klären" : `${billing.length} Abos bei Stripe klären`,
    title: billing.length === 1 ? "Ein Stripe-Abo wird belastet, gehört hier aber zu keiner Mitgliedschaft" : `${billing.length} Stripe-Abos werden belastet, gehören hier aber zu keiner Mitgliedschaft`,
    text: "Bei Stripe prüfen, kündigen und den Betrag zurückerstatten. Danach verschwindet der Hinweis von selbst.",
    label: "Bei Stripe öffnen", href: `https://dashboard.stripe.com/subscriptions/${encodeURIComponent(String(billing[0].subscription_id))}`, external: true,
  });
  const alerts = (camera?.admin ? camera.alerts ?? [] : []).filter(alert => !alert.resolved_at);
  if (alerts.length) list.push({ kind: "camera", short: alerts.length === 1 ? "1 Kamera meldet nichts" : `${alerts.length} Kameras melden nichts`, title: alerts.length === 1 ? `Eine Kamera bei ${alerts[0].gym_name} meldet nichts` : `${alerts.length} Kameras melden nichts`, text: alerts.length === 1 ? `Betroffen ist «${alerts[0].camera_name}».` : undefined, label: "Störung ansehen", href: "/admin/kamera-auftraege" });
  if (data.openFraud) list.push({ kind: "fraud", short: data.openFraud === 1 ? "1 Prüffall" : `${data.openFraud} Prüffälle`, title: data.openFraud === 1 ? "Ein Prüffall ist offen" : `${data.openFraud} Prüffälle sind offen`, text: "Die Rewards dieser Trainings warten auf deine Entscheidung.", label: "Prüffälle ansehen", href: "/admin/fraud" });
  if (data.applications.length) list.push({ kind: "application", short: data.applications.length === 1 ? "1 Bewerbung" : `${data.applications.length} Bewerbungen`, title: `${String(data.applications[0].gym_name)} möchte mitmachen`, text: [data.applications[0].contact_name, data.applications[0].city].filter(Boolean).join(", "), label: "Bewerbung ansehen", href: "/admin/applications" });
  const requested = (camera?.admin ? camera.orders : []).filter(order => order.status === "requested");
  if (requested.length) list.push({ kind: "order", short: requested.length === 1 ? "1 Kamera-Anfrage" : `${requested.length} Kamera-Anfragen`, title: `${requested[0].gym?.name ?? "Ein Studio"} wünscht ein Kamera-Angebot`, label: "Anfrage ansehen", href: "/admin/kamera-auftraege" });
  return list;
}

/* ---------- installer: the cameras of the next order ---------- */
export const checkDone = (check: AcceptanceCheck) => check.stream_stable && check.zones_visible && check.no_taboo_zones && check.worker_online && check.display_ok !== false;
export type CameraState = "planned" | "open" | "done";
const ORDER_URGENCY: Partial<Record<CameraOrder["status"], number>> = { installed: 0, installation: 1, site_visit: 2, accepted: 3, quoted: 8, requested: 9 };
export type Job = { order: CameraOrder; cameras: { name: string; state: CameraState }[]; attention: Attention | null; waiting: string; date: string | null; dateLabel: string };
/** The most urgent open order; finished protocols wait for the studio and step back. */
export function nextJob(orders: CameraOrder[], data: Pick<CameraData, "packages" | "acceptances">): Job | null {
  const jobs = orders.filter(order => order.status in ORDER_URGENCY).map(order => {
    const count = data.packages.find(item => item.id === order.package_id)?.cameras ?? 1;
    const checks = data.acceptances?.find(item => item.order_id === order.id)?.checks ?? [];
    const cameras = Array.from({ length: Math.max(count, checks.length) }, (_, index) => ({ name: checks[index]?.camera || `Kamera ${index + 1}`, state: (order.status !== "installed" ? "planned" : checks[index] && checkDone(checks[index]) ? "done" : "open") as CameraState }));
    const missing = cameras.filter(camera => camera.state === "open").length;
    const href = `#auftrag-${order.id}`;
    const name = order.gym?.name ?? "Studio";
    const attention: Attention | null =
      order.status === "installed" ? missing ? { title: missing === 1 ? "Eine Kamera ist noch zu prüfen" : `${missing} Kameras sind noch zu prüfen`, text: "Danach unterschreibt das Studio die Abnahme.", label: "Protokoll ausfüllen", href } : null
      : order.status === "installation" ? { title: `Montage bei ${name}`, text: "Melde sie hier, sobald alle Kameras hängen.", label: "Montage melden", href }
      : order.status === "site_visit" || order.status === "accepted" ? { title: `Begehung bei ${name}`, text: "Lege vor Ort die Kamerapositionen fest und melde sie hier.", label: "Begehung melden", href }
      : null;
    const visit = order.status === "site_visit" || order.status === "accepted";
    const date = visit ? order.site_visit_at : order.status === "installation" ? order.installation_at : null;
    return { order, cameras, attention, date, dateLabel: visit ? "Begehung" : "Montage", waiting: order.status === "installed" ? "Das Protokoll ist fertig. Jetzt unterschreibt das Studio." : "Wartet auf das Angebot und die Zusage des Studios." };
  });
  const rank = (job: Job) => (job.attention ? 0 : 20) + (ORDER_URGENCY[job.order.status] ?? 10);
  return jobs.sort((a, b) => rank(a) - rank(b) || String(a.date ?? "9").localeCompare(String(b.date ?? "9")))[0] ?? null;
}

/** "heute", "morgen", "in 5 Tagen", "seit 2 Tagen fällig" */
export function countdown(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  return days === 0 ? "heute" : days === 1 ? "morgen" : days > 1 ? `in ${days} Tagen` : days === -1 ? "seit gestern fällig" : `seit ${-days} Tagen fällig`;
}
