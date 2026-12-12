const LOCALE = "de-CH";

function toDate(value: unknown) {
  if (value == null || value === "") return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 12.12.2026 */
export function formatDate(value: unknown) {
  const date = toDate(value);
  if (!date) return "—";
  // Plain dates (2026-12-12) are calendar days, not instants: never shift them by the time zone.
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const [y, m, d] = String(value).split("-");
    return `${d}.${m}.${y}`;
  }
  return date.toLocaleDateString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** 12.12.2026, 14:05 */
export function formatDateTime(value: unknown) {
  const date = toDate(value);
  if (!date) return "—";
  return date.toLocaleString(LOCALE, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatTime(value: unknown) {
  const date = toDate(value);
  return date ? date.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" }) : "—";
}

/** "vor 5 Min.", "gestern", "in 3 Tagen" */
export function formatRelative(value: unknown, now = Date.now()) {
  const date = toDate(value);
  if (!date) return "—";
  const diff = date.getTime() - now;
  const abs = Math.abs(diff);
  const minute = 60_000, hour = 60 * minute, dayMs = 24 * hour;
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto", style: "short" });
  if (abs < minute) return "gerade eben";
  if (abs < hour) return rtf.format(Math.round(diff / minute), "minute");
  if (abs < dayMs) return rtf.format(Math.round(diff / hour), "hour");
  if (abs < 30 * dayMs) return rtf.format(Math.round(diff / dayMs), "day");
  return formatDate(value);
}

export function formatMoney(value: unknown, currency: unknown = "CHF") {
  if (value == null || value === "") return "—";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "—";
  const code = String(currency || "CHF").trim().toUpperCase();
  try {
    return new Intl.NumberFormat(LOCALE, { style: "currency", currency: code, minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export function formatNumber(value: unknown, digits = 0) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat(LOCALE, { maximumFractionDigits: digits }).format(number) : "—";
}

export function formatDuration(minutes: unknown) {
  if (minutes == null || minutes === "") return "—";
  const total = Math.round(Number(minutes));
  if (!Number.isFinite(total)) return "—";
  if (total < 60) return `${total} Min.`;
  const h = Math.floor(total / 60), m = total % 60;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}

/** Short, stable label for an id that has no readable name. */
export function shortId(value: unknown) {
  const text = String(value ?? "");
  return text ? `#${text.replace(/-/g, "").slice(0, 6).toUpperCase()}` : "—";
}

export function initials(name: unknown) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Reads "a.b.c" from nested rows (PostgREST embeds may be objects or one-element arrays). */
export function readPath(row: Record<string, unknown> | null | undefined, path: string): unknown {
  let current: unknown = row;
  for (const part of path.split(".")) {
    if (Array.isArray(current)) current = current[0];
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return Array.isArray(current) && current.length <= 1 && (current[0] == null || typeof current[0] !== "object") ? current[0] : current;
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Counts per calendar day for the last `days` days (oldest first). */
export function dailySeries(values: unknown[], days: number, now = new Date()) {
  const today = startOfDay(now).getTime();
  const buckets = Array.from({ length: days }, (_, index) => ({ date: new Date(today - (days - 1 - index) * 86_400_000), value: 0 }));
  for (const value of values) {
    const date = toDate(value);
    if (!date) continue;
    const index = days - 1 - Math.floor((today - startOfDay(date).getTime()) / 86_400_000);
    if (index >= 0 && index < days) buckets[index].value += 1;
  }
  return buckets;
}
