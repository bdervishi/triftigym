import type { ReactNode } from "react";
import { formatDate, formatDateTime, formatDuration, formatMoney, formatNumber, formatRelative, readPath, shortId } from "@/lib/portal/format";
import { auditLabel, fraudTypeLabel, statusInfo, stripeEventLabel } from "@/lib/portal/status";
import type { KpiItem } from "@/components/portal/ui";

export type Row = Record<string, unknown>;
export type ViewKind = "table" | "cards" | "board" | "timeline";
export type FieldKind = "text" | "strong" | "date" | "datetime" | "relative" | "money" | "number" | "duration" | "status" | "email" | "id" | "mono" | "custom";

export type Field = {
  key: string;
  label: string;
  kind?: FieldKind;
  /** Dotted path into the row (embeds), defaults to key. */
  path?: string;
  vocab?: string;
  currencyPath?: string;
  render?: (row: Row) => ReactNode;
  /** Plain text for search, sorting and CSV. */
  text?: (row: Row) => string;
  table?: boolean;
  align?: "right";
};

export type SectionConfig = {
  title: string;
  description: string;
  fields: Field[];
  status?: { path: string; vocab: string };
  card: { title: (row: Row) => ReactNode; subtitle?: (row: Row) => ReactNode; figure?: (row: Row) => ReactNode; meta: string[]; avatar?: (row: Row) => string };
  views: ViewKind[];
  defaultView?: ViewKind;
  timeline?: string;
  sorts: { label: string; key: string; dir: "asc" | "desc" }[];
  kpis?: (rows: Row[]) => KpiItem[];
  transform?: (rows: Row[]) => Row[];
  empty: string;
};

const val = (row: Row, path: string) => readPath(row, path);
const sum = (rows: Row[], path: string) => rows.reduce((total, row) => total + (Number(val(row, path)) || 0), 0);
const count = (rows: Row[], path: string, ...values: string[]) => rows.filter(row => values.includes(String(val(row, path)))).length;
const since = (rows: Row[], path: string, days: number) => rows.filter(row => { const t = Date.parse(String(val(row, path) ?? "")); return t && Date.now() - t < days * 86_400_000; });
const person = (row: Row, path = "profiles") => String(val(row, `${path}.full_name`) || val(row, `${path}.email`) || "");
const memberLabel = (row: Row) => person(row) || `Mitglied ${shortId(row.user_id)}`;
const gymName = (row: Row) => String(val(row, "gyms.name") || "Gym");
const place = (row: Row) => [val(row, "gyms.name"), val(row, "gym_locations.name")].filter(Boolean).join(" · ") || "Standort";

export function fieldText(field: Field, row: Row): string {
  if (field.text) return field.text(row);
  const value = val(row, field.path ?? field.key);
  switch (field.kind) {
    case "date": return formatDate(value);
    case "datetime": return formatDateTime(value);
    case "relative": return formatDateTime(value);
    case "money": return formatMoney(value, field.currencyPath ? val(row, field.currencyPath) : "CHF");
    case "number": return formatNumber(value);
    case "duration": return formatDuration(value);
    case "status": return statusInfo(field.vocab ?? "", value).label;
    case "id": return shortId(value);
    default: return value == null || value === "" ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}

/* ---------- shared field sets ---------- */
const checkinFields = (withMember: boolean): Field[] => [
  ...(withMember ? [{ key: "member", label: "Mitglied", kind: "custom", text: memberLabel } as Field] : []),
  { key: "place", label: "Standort", kind: "strong", text: place },
  { key: "checked_in_at", label: "Eingecheckt", kind: "datetime" },
  { key: "checked_out_at", label: "Ausgecheckt", kind: "datetime" },
  { key: "duration_minutes", label: "Dauer", kind: "duration", align: "right" },
  { key: "status", label: "Status", kind: "status", vocab: "checkin" },
  { key: "fraud_status", label: "Prüfung", kind: "status", vocab: "fraud", table: false },
];
const checkinKpis = (rows: Row[]): KpiItem[] => {
  const done = rows.filter(row => row.status === "checked_out");
  const avg = done.length ? sum(done, "duration_minutes") / done.length : 0;
  return [
    { label: "Check-ins (30 Tage)", value: formatNumber(since(rows, "checked_in_at", 30).length), hint: `${formatNumber(since(rows, "checked_in_at", 7).length)} in den letzten 7 Tagen` },
    { label: "Gerade im Training", value: formatNumber(count(rows, "status", "checked_in")), tone: "accent", hint: "offene Check-ins" },
    { label: "Ø Trainingsdauer", value: avg ? formatDuration(avg) : "—", hint: `${formatNumber(done.length)} abgeschlossene Trainings` },
    { label: "Abgelaufen", value: formatNumber(count(rows, "status", "cancelled")), tone: "neutral", hint: "ohne Checkout nach 5 Std." },
  ];
};
const payoutFields: Field[] = [
  { key: "gym", label: "Gym", kind: "strong", text: gymName },
  { key: "period", label: "Zeitraum", kind: "custom", text: row => `${formatDate(row.period_start)} – ${formatDate(row.period_end)}` },
  { key: "gross_member_revenue", label: "Mitgliederumsatz", kind: "money", currencyPath: "currency", align: "right" },
  { key: "rewards_amount", label: "Rewards", kind: "money", currencyPath: "currency", align: "right" },
  { key: "platform_fee", label: "Plattformgebühr", kind: "money", currencyPath: "currency", align: "right" },
  { key: "amount", label: "Auszahlung", kind: "money", currencyPath: "currency", align: "right" },
  { key: "status", label: "Status", kind: "status", vocab: "payout" },
];
const payoutKpis = (rows: Row[]): KpiItem[] => [
  { label: "Ausgezahlt", value: formatMoney(sum(rows.filter(row => row.status === "paid"), "amount")), tone: "good" },
  { label: "Offen / unterwegs", value: formatMoney(sum(rows.filter(row => ["pending", "available", "in_transit"].includes(String(row.status))), "amount")), tone: "warn" },
  { label: "Mitgliederumsatz", value: formatMoney(sum(rows, "gross_member_revenue")), hint: `${rows.length} Abrechnungen` },
  { label: "Plattformgebühren", value: formatMoney(sum(rows, "platform_fee")) },
];
const payoutCard: SectionConfig["card"] = { title: gymName, subtitle: row => `${formatDate(row.period_start)} – ${formatDate(row.period_end)}`, figure: row => formatMoney(row.amount, row.currency), meta: ["gross_member_revenue", "rewards_amount", "status"] };

/* ---------- member ---------- */
const member: Record<string, SectionConfig> = {
  activity: {
    title: "Trainings", description: "Ein- und Auschecken per QR-Code am Empfang. Jedes gültige Training bringt dir einen Reward.",
    fields: checkinFields(false), status: { path: "status", vocab: "checkin" },
    card: { title: place, subtitle: row => formatDateTime(row.checked_in_at), figure: row => formatDuration(row.duration_minutes), meta: ["status"] },
    views: ["timeline", "cards", "table"], defaultView: "timeline", timeline: "checked_in_at",
    sorts: [{ label: "Neueste zuerst", key: "checked_in_at", dir: "desc" }, { label: "Längste zuerst", key: "duration_minutes", dir: "desc" }],
    kpis: rows => [
      { label: "Diesen Monat", value: formatNumber(rows.filter(row => String(row.checked_in_at ?? "").slice(0, 7) === new Date().toISOString().slice(0, 7)).length), hint: "Trainings" },
      { label: "Ø Dauer", value: (() => { const done = rows.filter(row => row.status === "checked_out"); return done.length ? formatDuration(sum(done, "duration_minutes") / done.length) : "—"; })() },
      { label: "Insgesamt", value: formatNumber(count(rows, "status", "checked_out")), hint: "abgeschlossen" },
    ],
    empty: "Noch keine Trainings. Scanne beim nächsten Besuch den QR-Code am Empfang.",
  },
  rewards: {
    title: "Reward-Wallet", description: "Jedes gültige Training schreibt dir Guthaben gut, bis zum Monatslimit deines Tarifs. Es wird automatisch von deiner nächsten Abo-Rechnung abgezogen.",
    fields: [
      { key: "reward_date", label: "Datum", kind: "date" },
      { key: "amount", label: "Betrag", kind: "money", currencyPath: "currency", align: "right" },
      { key: "status", label: "Status", kind: "status", vocab: "reward" },
    ],
    status: { path: "status", vocab: "reward" },
    card: { title: row => formatMoney(row.amount, row.currency), subtitle: row => formatDate(row.reward_date), meta: ["status"] },
    views: ["timeline", "table"], defaultView: "timeline", timeline: "reward_date",
    sorts: [{ label: "Neueste zuerst", key: "reward_date", dir: "desc" }, { label: "Betrag", key: "amount", dir: "desc" }],
    kpis: rows => [
      { label: "Freigegeben", value: formatMoney(sum(rows.filter(row => row.status === "available"), "amount")), tone: "good", hint: "insgesamt gutgeschrieben" },
      { label: "Vorgemerkt", value: formatMoney(sum(rows.filter(row => row.status === "pending"), "amount")), tone: "info" },
      { label: "In Prüfung", value: formatMoney(sum(rows.filter(row => row.status === "held"), "amount")), tone: "warn" },
    ],
    empty: "Noch keine Rewards. Nach deinem ersten gültigen Training erscheint hier dein Guthaben.",
  },
  gyms: {
    title: "Partner-Gyms", description: "Mit deiner Mitgliedschaft trainierst du in allen freigegebenen Partner-Gyms.",
    fields: [
      { key: "name", label: "Gym", kind: "strong" }, { key: "city", label: "Ort" },
      { key: "address", label: "Adresse", text: row => [row.address, [row.postal_code, row.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—" },
      { key: "description", label: "Beschreibung", table: false },
    ],
    card: { title: row => String(row.name ?? "Gym"), subtitle: row => [row.address, row.city].filter(Boolean).join(", "), meta: ["description"] },
    views: ["cards", "table"], defaultView: "cards",
    sorts: [{ label: "Name A–Z", key: "name", dir: "asc" }, { label: "Ort A–Z", key: "city", dir: "asc" }],
    empty: "Noch keine Partner-Gyms freigegeben.",
  },
};

/* ---------- gym ---------- */
const gym: Record<string, SectionConfig> = {
  checkins: {
    title: "Check-ins", description: "Alle Besuche an deinen Standorten, live aktualisiert beim Öffnen.",
    fields: checkinFields(true), status: { path: "status", vocab: "checkin" },
    card: { title: memberLabel, subtitle: row => formatDateTime(row.checked_in_at), figure: row => formatDuration(row.duration_minutes), meta: ["place", "status"] },
    views: ["table", "timeline", "board", "cards"], timeline: "checked_in_at",
    sorts: [{ label: "Neueste zuerst", key: "checked_in_at", dir: "desc" }, { label: "Längste zuerst", key: "duration_minutes", dir: "desc" }],
    kpis: checkinKpis, empty: "Noch keine Check-ins. Sobald Mitglieder den QR-Code scannen, erscheinen sie hier.",
  },
  members: {
    title: "Mitglieder", description: "Wer bei dir trainiert, wie oft und wann zuletzt. Kontaktdaten bleiben privat.",
    transform: rows => {
      const byUser = new Map<string, Row & { visits: number; minutes: number; finished: number }>();
      for (const row of rows) {
        const key = String(row.user_id);
        const entry = byUser.get(key) ?? { id: key, user_id: key, profiles: row.profiles, visits: 0, minutes: 0, finished: 0, last_visit: row.checked_in_at, active: false, home: place(row) };
        entry.visits += 1;
        if (row.status === "checked_out") { entry.finished += 1; entry.minutes += Number(row.duration_minutes) || 0; }
        if (row.status === "checked_in") entry.active = true;
        if (String(row.checked_in_at) > String(entry.last_visit)) entry.last_visit = row.checked_in_at;
        byUser.set(key, entry);
      }
      return [...byUser.values()].map(entry => ({ ...entry, avg_minutes: entry.finished ? entry.minutes / entry.finished : null, presence: entry.active ? "checked_in" : "checked_out" }));
    },
    fields: [
      { key: "member", label: "Mitglied", kind: "custom", text: memberLabel },
      { key: "visits", label: "Besuche", kind: "number", align: "right" },
      { key: "avg_minutes", label: "Ø Dauer", kind: "duration", align: "right" },
      { key: "last_visit", label: "Zuletzt", kind: "relative" },
      { key: "home", label: "Standort" },
      { key: "presence", label: "Jetzt", kind: "custom", text: row => row.active ? "Im Training" : "—" },
    ],
    card: { title: memberLabel, subtitle: row => `Zuletzt ${formatRelative(row.last_visit)}`, figure: row => `${row.visits}×`, meta: ["avg_minutes", "presence"], avatar: memberLabel },
    views: ["table", "cards"],
    sorts: [{ label: "Meiste Besuche", key: "visits", dir: "desc" }, { label: "Zuletzt aktiv", key: "last_visit", dir: "desc" }],
    kpis: rows => [
      { label: "Aktive Mitglieder", value: formatNumber(rows.length), hint: "mit Besuch in den Daten" },
      { label: "Gerade im Training", value: formatNumber(rows.filter(row => row.active).length), tone: "accent" },
      { label: "Stammgäste", value: formatNumber(rows.filter(row => Number(row.visits) >= 8).length), hint: "8+ Besuche" },
      { label: "Ø Besuche", value: rows.length ? formatNumber(sum(rows, "visits") / rows.length, 1) : "—" },
    ],
    empty: "Noch keine Besuche an deinen Standorten.",
  },
  revenue: { title: "Umsatz", description: "Monatliche Abrechnungen: Mitgliederumsatz, Rewards, Plattformgebühr und deine Auszahlung.", fields: payoutFields, status: { path: "status", vocab: "payout" }, card: payoutCard, views: ["table", "cards"], sorts: [{ label: "Neueste zuerst", key: "period_start", dir: "desc" }, { label: "Höchste Auszahlung", key: "amount", dir: "desc" }], kpis: payoutKpis, empty: "Noch keine Abrechnungen. Die erste erscheint nach dem ersten vollen Monat." },
  payouts: { title: "Auszahlungen", description: "Status deiner Auszahlungen.", fields: payoutFields, status: { path: "status", vocab: "payout" }, card: payoutCard, views: ["board", "table", "cards"], defaultView: "board", sorts: [{ label: "Neueste zuerst", key: "period_start", dir: "desc" }], kpis: payoutKpis, empty: "Noch keine Auszahlungen. Sie benötigen die Stripe-Connect-Einrichtung." },
  settings: {
    title: "Team & Zugänge", description: "Wer dein Gym im Partnerportal verwalten darf.",
    fields: [
      { key: "person", label: "Person", kind: "custom", text: row => person(row) || `Konto ${shortId(row.user_id)}` },
      { key: "email", label: "E-Mail", path: "profiles.email", kind: "email" },
      { key: "gym", label: "Gym", text: gymName },
      { key: "role", label: "Rolle", kind: "status", vocab: "role" },
      { key: "created_at", label: "Seit", kind: "date" },
    ],
    card: { title: row => person(row) || `Konto ${shortId(row.user_id)}`, subtitle: gymName, meta: ["role", "created_at"], avatar: row => person(row) || "?" },
    views: ["table", "cards"], sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }],
    empty: "Noch keine Teamzugänge.",
  },
  profile: {
    title: "Gym-Profil", description: "So erscheint dein Gym bei Mitgliedern. Inhaber pflegen Beschreibung, Adresse, Kontakt und Öffnungszeiten hier selbst; Status und Team verwaltet das Gymora-Team.",
    fields: [
      { key: "name", label: "Name", kind: "strong" }, { key: "city", label: "Ort" },
      { key: "address", label: "Adresse", text: row => [row.address, [row.postal_code, row.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—" },
      { key: "status", label: "Status", kind: "status", vocab: "gym" }, { key: "description", label: "Beschreibung", table: false }, { key: "created_at", label: "Partner seit", kind: "date" },
    ],
    status: { path: "status", vocab: "gym" },
    card: { title: row => String(row.name ?? "Gym"), subtitle: row => [row.address, row.city].filter(Boolean).join(", "), meta: ["status", "description"] },
    views: ["cards", "table"], defaultView: "cards", sorts: [{ label: "Name A–Z", key: "name", dir: "asc" }],
    empty: "Diesem Konto ist noch kein Gym zugeordnet.",
  },
};

/* ---------- admin ---------- */
const applicationFields: Field[] = [
  { key: "gym_name", label: "Gym", kind: "strong" }, { key: "city", label: "Ort" }, { key: "contact_name", label: "Kontakt" },
  { key: "email", label: "E-Mail", kind: "email" }, { key: "phone", label: "Telefon", table: false }, { key: "gym_type", label: "Art", table: false },
  { key: "message", label: "Nachricht", table: false }, { key: "status", label: "Status", kind: "status", vocab: "application" }, { key: "created_at", label: "Eingang", kind: "relative" },
];
const applications: SectionConfig = {
  title: "Partnerbewerbungen", description: "Neue Gyms, die Gymora-Partner werden möchten. Prüfen, freigeben oder ablehnen.",
  fields: applicationFields, status: { path: "status", vocab: "application" },
  card: { title: row => String(row.gym_name ?? "Gym"), subtitle: row => [row.contact_name, row.city].filter(Boolean).join(" · "), meta: ["status", "created_at"] },
  views: ["board", "table", "cards"], defaultView: "board",
  sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }, { label: "Gym A–Z", key: "gym_name", dir: "asc" }],
  kpis: rows => [
    { label: "Neu eingegangen", value: formatNumber(count(rows, "status", "new")), tone: "info" },
    { label: "In Prüfung", value: formatNumber(count(rows, "status", "reviewing")), tone: "warn" },
    { label: "Freigegeben", value: formatNumber(count(rows, "status", "accepted")), tone: "good" },
    { label: "Abgelehnt", value: formatNumber(count(rows, "status", "rejected")), tone: "neutral" },
  ],
  empty: "Noch keine Bewerbungen. Neue Anfragen über die Partnerseite erscheinen hier.",
};
const admin: Record<string, SectionConfig> = {
  overview: applications,
  applications,
  gyms: {
    title: "Partner-Gyms", description: "Alle Gyms der Plattform mit Status. Neue Gyms nimmst du über „Neues Gym aufnehmen“ auf.",
    fields: [
      { key: "name", label: "Gym", kind: "strong" }, { key: "city", label: "Ort" },
      { key: "address", label: "Adresse", text: row => [row.address, [row.postal_code, row.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—", table: false },
      { key: "owner", label: "Betreiber", text: row => person(row) || "Noch nicht zugewiesen" },
      { key: "status", label: "Status", kind: "status", vocab: "gym" }, { key: "created_at", label: "Aufgenommen", kind: "date" }, { key: "description", label: "Beschreibung", table: false },
    ],
    status: { path: "status", vocab: "gym" },
    card: { title: row => String(row.name ?? "Gym"), subtitle: row => [row.city, person(row)].filter(Boolean).join(" · "), meta: ["status", "created_at"] },
    views: ["table", "board", "cards"],
    sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }, { label: "Name A–Z", key: "name", dir: "asc" }, { label: "Ort A–Z", key: "city", dir: "asc" }],
    kpis: rows => [
      { label: "Freigegeben", value: formatNumber(count(rows, "status", "approved")), tone: "good", hint: "für Mitglieder sichtbar" },
      { label: "In Prüfung", value: formatNumber(count(rows, "status", "pending", "under_review")), tone: "warn" },
      { label: "Gesperrt / abgelehnt", value: formatNumber(count(rows, "status", "suspended", "rejected")), tone: "alert" },
      { label: "Städte", value: formatNumber(new Set(rows.map(row => row.city)).size) },
    ],
    empty: "Noch keine Partner-Gyms. Nimm das erste Gym über „Neues Gym aufnehmen“ auf.",
  },
  members: {
    title: "Konten", description: "Alle Konten mit Rolle und aktueller Mitgliedschaft.",
    fields: [
      { key: "full_name", label: "Name", kind: "strong", text: row => String(row.full_name || "Ohne Namen") },
      { key: "email", label: "E-Mail", kind: "email" },
      { key: "role", label: "Rolle", kind: "status", vocab: "role" },
      { key: "membership", label: "Mitgliedschaft", kind: "custom", text: row => { const current = (Array.isArray(row.memberships) ? row.memberships : []).find((m: Row) => ["active", "trialing", "past_due", "paused"].includes(String(m.status))) as Row | undefined; return current ? `${val(current, "membership_plans.name") ?? "Tarif"} · ${statusInfo("membership", current.status).label}` : "—"; } },
      { key: "created_at", label: "Registriert", kind: "date" },
    ],
    status: { path: "role", vocab: "role" },
    card: { title: row => String(row.full_name || "Ohne Namen"), subtitle: row => String(row.email ?? ""), meta: ["role", "membership"], avatar: row => String(row.full_name || row.email || "?") },
    views: ["table", "cards"],
    sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }, { label: "Name A–Z", key: "full_name", dir: "asc" }],
    kpis: rows => {
      const withMembership = rows.filter(row => (Array.isArray(row.memberships) ? row.memberships : []).some((m: Row) => ["active", "trialing", "past_due"].includes(String(m.status))));
      return [
        { label: "Konten", value: formatNumber(rows.length), hint: `${formatNumber(since(rows, "created_at", 30).length)} neu in 30 Tagen` },
        { label: "Mitglieder", value: formatNumber(count(rows, "role", "member")) },
        { label: "Mit aktivem Abo", value: formatNumber(withMembership.length), tone: "good" },
        { label: "Gym-Teams", value: formatNumber(count(rows, "role", "gym_owner", "gym_manager")), tone: "info" },
      ];
    },
    empty: "Noch keine Konten.",
  },
  rewards: {
    title: "Rewards", description: "Alle Gutschriften an Mitglieder. Zurückgehaltene Rewards warten auf eine Prüfung.",
    fields: [
      { key: "member", label: "Mitglied", kind: "custom", text: memberLabel },
      { key: "reward_date", label: "Datum", kind: "date" },
      { key: "amount", label: "Betrag", kind: "money", currencyPath: "currency", align: "right" },
      { key: "status", label: "Status", kind: "status", vocab: "reward" },
    ],
    status: { path: "status", vocab: "reward" },
    card: { title: memberLabel, subtitle: row => formatDate(row.reward_date), figure: row => formatMoney(row.amount, row.currency), meta: ["status"], avatar: memberLabel },
    views: ["table", "timeline", "board"], timeline: "reward_date",
    sorts: [{ label: "Neueste zuerst", key: "reward_date", dir: "desc" }, { label: "Betrag", key: "amount", dir: "desc" }],
    kpis: rows => [
      { label: "Freigegeben", value: formatMoney(sum(rows.filter(row => row.status === "available"), "amount")), tone: "good", hint: `${count(rows, "status", "available")} Rewards` },
      { label: "Vorgemerkt", value: formatMoney(sum(rows.filter(row => row.status === "pending"), "amount")), tone: "info" },
      { label: "Zurückgehalten", value: formatMoney(sum(rows.filter(row => row.status === "held"), "amount")), tone: "warn", hint: "warten auf Prüfung" },
      { label: "Verfallen", value: formatNumber(count(rows, "status", "cancelled", "reversed")), tone: "neutral", hint: "zu kurz oder storniert" },
    ],
    empty: "Noch keine Rewards.",
  },
  payments: {
    title: "Zahlungen", description: "Ereignisse aus Stripe: Abschlüsse, Rechnungen und fehlgeschlagene Zahlungen.",
    fields: [
      { key: "type", label: "Ereignis", kind: "strong", text: row => stripeEventLabel(row.type) },
      { key: "event_id", label: "Stripe-ID", kind: "mono" },
      { key: "status", label: "Verarbeitung", kind: "status", vocab: "stripe" },
      { key: "processed_at", label: "Verarbeitet", kind: "datetime" },
    ],
    status: { path: "status", vocab: "stripe" },
    card: { title: row => stripeEventLabel(row.type), subtitle: row => formatDateTime(row.created_at), meta: ["event_id", "status"] },
    views: ["timeline", "table"], defaultView: "timeline", timeline: "created_at",
    sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }],
    kpis: rows => [
      { label: "Ereignisse (30 Tage)", value: formatNumber(since(rows, "created_at", 30).length) },
      { label: "Neue Abos", value: formatNumber(rows.filter(row => row.type === "customer.subscription.created").length), tone: "good" },
      { label: "Fehlgeschlagene Zahlungen", value: formatNumber(rows.filter(row => row.type === "invoice.payment_failed").length), tone: "alert" },
      { label: "Kündigungen", value: formatNumber(rows.filter(row => row.type === "customer.subscription.deleted").length), tone: "neutral" },
    ],
    empty: "Noch keine Zahlungsereignisse. Sie erscheinen, sobald der Stripe-Webhook eingerichtet ist.",
  },
  payouts: { title: "Gym-Auszahlungen", description: "Monatliche Abrechnungen aller Partner-Gyms.", fields: payoutFields, status: { path: "status", vocab: "payout" }, card: payoutCard, views: ["table", "board", "cards"], sorts: [{ label: "Neueste zuerst", key: "period_start", dir: "desc" }, { label: "Höchste Auszahlung", key: "amount", dir: "desc" }], kpis: payoutKpis, empty: "Noch keine Abrechnungen. Auszahlungen benötigen die Stripe-Connect-Einrichtung." },
  fraud: {
    title: "Prüffälle", description: "Auffällige Check-ins. Betroffene Rewards bleiben zurückgehalten, bis der Fall erledigt ist.",
    fields: [
      { key: "type", label: "Auffälligkeit", kind: "strong", text: row => fraudTypeLabel(row.type) },
      { key: "member", label: "Mitglied", kind: "custom", text: memberLabel },
      { key: "severity", label: "Schwere", kind: "status", vocab: "severity" },
      { key: "status", label: "Status", kind: "status", vocab: "review" },
      { key: "created_at", label: "Erkannt", kind: "relative" },
    ],
    status: { path: "status", vocab: "review" },
    card: { title: row => fraudTypeLabel(row.type), subtitle: memberLabel, meta: ["severity", "created_at"] },
    views: ["board", "table"], defaultView: "board",
    sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }],
    kpis: rows => [
      { label: "Offen", value: formatNumber(count(rows, "status", "open")), tone: "alert" },
      { label: "In Bearbeitung", value: formatNumber(count(rows, "status", "reviewing")), tone: "warn" },
      { label: "Hohe Schwere", value: formatNumber(rows.filter(row => ["high", "critical"].includes(String(row.severity)) && ["open", "reviewing"].includes(String(row.status))).length), tone: "alert", hint: "offen" },
      { label: "Erledigt", value: formatNumber(count(rows, "status", "resolved", "dismissed")), tone: "good" },
    ],
    empty: "Keine Prüffälle. Alles unauffällig.",
  },
  analytics: {
    title: "Analytics", description: "Trainingsaktivität der letzten Wochen über alle Partner-Gyms.",
    fields: checkinFields(false), status: { path: "status", vocab: "checkin" },
    card: { title: place, subtitle: row => formatDateTime(row.checked_in_at), meta: ["status"] },
    views: ["table"], sorts: [{ label: "Neueste zuerst", key: "checked_in_at", dir: "desc" }],
    kpis: checkinKpis, empty: "Noch keine Trainingsdaten.",
  },
  settings: {
    title: "Systemprotokoll", description: "Alle sicherheitsrelevanten Vorgänge der Plattform, neueste zuerst.",
    fields: [
      { key: "action", label: "Vorgang", kind: "strong", text: row => auditLabel(row.action) },
      { key: "actor", label: "Ausgelöst von", text: row => person(row) || "System" },
      { key: "entity_type", label: "Objekt", text: row => String(row.entity_type ?? "—").replaceAll("_", " ") },
      { key: "entity_id", label: "Objekt-ID", kind: "id", table: false },
      { key: "created_at", label: "Zeitpunkt", kind: "datetime" },
    ],
    card: { title: row => auditLabel(row.action), subtitle: row => formatDateTime(row.created_at), meta: ["actor", "entity_type"] },
    views: ["timeline", "table"], defaultView: "timeline", timeline: "created_at",
    sorts: [{ label: "Neueste zuerst", key: "created_at", dir: "desc" }],
    empty: "Noch keine protokollierten Vorgänge.",
  },
};

export const sectionConfigs: Record<"member" | "gym" | "admin", Record<string, SectionConfig>> = { member, gym, admin };
