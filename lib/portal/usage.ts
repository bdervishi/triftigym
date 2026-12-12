/** Device utilisation (Auslastung): types and pure helpers for the usage pages and the member hint. */

export type DeviceStatus = "available" | "occupied" | "clearing" | "offline";
export type UsageDevice = {
  device_id: string; name: string; category: string;
  gym_id: string; gym_name: string; gym_city: string | null; camera_name: string | null;
  status: DeviceStatus;
  occupied_minutes: number; observed_minutes: number; sessions: number; longest_minutes: number;
  // From migration 0018: limit for the traffic light and the busiest weekday hour of the period.
  max_minutes?: number | null; peak_load?: number | null; peak_dow?: number | null; peak_hour?: number | null;
};
export type UsageSlot = { occupied_minutes: number; observed_minutes: number };
export type UsageReport = {
  from: string; to: string; days: number;
  devices: UsageDevice[];
  daily: ({ day: string } & UsageSlot)[];
  heatmap: ({ dow: number; hour: number } & UsageSlot)[];
};
export type ForecastHour = { hour: number; load: number };

export const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;
/** A cell needs this much camera time before its share is shown, so a few minutes never read as "100 %". */
export const MIN_OBSERVED_MINUTES = 30;

/** Occupied share of the observed time (0–1), or null without enough observation. */
export function share(slot: UsageSlot, minObserved = 1): number | null {
  if (!slot || !(slot.observed_minutes >= minObserved) || slot.observed_minutes <= 0) return null;
  return Math.min(1, Math.max(0, slot.occupied_minutes / slot.observed_minutes));
}

export function formatShare(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)} %`;
}

export function slotLabel(dow: number, hour: number) {
  return `${WEEKDAYS[dow - 1] ?? "?"} ${hour}–${hour + 1} Uhr`;
}

export function totals(devices: UsageDevice[]): UsageSlot & { sessions: number } {
  return devices.reduce((sum, device) => ({
    occupied_minutes: sum.occupied_minutes + device.occupied_minutes,
    observed_minutes: sum.observed_minutes + device.observed_minutes,
    sessions: sum.sessions + device.sessions,
  }), { occupied_minutes: 0, observed_minutes: 0, sessions: 0 });
}

/** Busiest and quietest weekday/hour with enough observation. */
export function peakAndQuiet(heatmap: UsageReport["heatmap"]) {
  const cells = heatmap.map(cell => ({ ...cell, load: share(cell, MIN_OBSERVED_MINUTES) })).filter(cell => cell.load != null) as ({ dow: number; hour: number; load: number } & UsageSlot)[];
  if (!cells.length) return { peak: null, quiet: null };
  const sorted = [...cells].sort((a, b) => a.load - b.load || b.observed_minutes - a.observed_minutes);
  return { peak: sorted[sorted.length - 1], quiet: sorted[0] };
}

/** Hours to draw in the heatmap: the observed range, at least 6–22 Uhr. */
export function heatmapHours(heatmap: UsageReport["heatmap"]) {
  const observed = heatmap.filter(cell => cell.observed_minutes > 0).map(cell => cell.hour);
  const first = Math.min(6, ...observed), last = Math.max(22, ...observed);
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

export function categoryLoad(devices: UsageDevice[]) {
  const groups = new Map<string, UsageSlot & { devices: number }>();
  for (const device of devices) {
    const key = device.category?.trim() || "Ohne Kategorie";
    const group = groups.get(key) ?? { occupied_minutes: 0, observed_minutes: 0, devices: 0 };
    group.occupied_minutes += device.occupied_minutes; group.observed_minutes += device.observed_minutes; group.devices += 1;
    groups.set(key, group);
  }
  return [...groups.entries()].map(([category, group]) => ({ category, devices: group.devices, load: share(group, MIN_OBSERVED_MINUTES) }))
    .sort((a, b) => (b.load ?? -1) - (a.load ?? -1));
}

/** Short hint for members next to a device: typical load at this hour and when it gets quieter today. */
export function forecastHint(hours: ForecastHour[] | undefined, nowHour: number): string | null {
  if (!hours?.length) return null;
  const current = hours.find(item => item.hour === nowHour);
  if (!current) return null;
  if (current.load < 0.25) return "Um diese Zeit meist frei";
  if (current.load < 0.6) return "Um diese Zeit mässig genutzt";
  const calmer = hours.find(item => item.hour > nowHour && item.load < 0.35);
  return calmer ? `Um diese Zeit oft belegt · ruhiger ab ${calmer.hour} Uhr` : "Um diese Zeit oft belegt";
}

/* ---------- sample data for the presentation mode (never stored) ---------- */
const demoDevices: [string, string, number, DeviceStatus][] = [
  ["Laufband 01", "Cardio", 0.62, "occupied"], ["Laufband 02", "Cardio", 0.55, "available"], ["Crosstrainer", "Cardio", 0.34, "available"],
  ["Rudergerät", "Cardio", 0.18, "available"], ["Beinpresse", "Kraft", 0.71, "occupied"], ["Brustpresse", "Kraft", 0.48, "clearing"],
  ["Latzug", "Kraft", 0.41, "available"], ["Kabelzug", "Kraft", 0.27, "offline"],
];
/** Typical evening and morning peaks, quieter around noon and on Sundays. */
function demoCurve(dow: number, hour: number) {
  if (hour < 6 || hour > 22) return 0;
  const morning = Math.exp(-((hour - 7.5) ** 2) / 2) * 0.55;
  const evening = Math.exp(-((hour - 18.5) ** 2) / 3) * 0.85;
  const weekday = dow <= 5 ? 1 : dow === 6 ? 0.75 : 0.5;
  return Math.min(0.95, (0.12 + morning + evening) * weekday);
}

export type UsageInsight = { tone: "warn" | "info"; title: string; text: string; devices: string[] };
/** A device this full in its busiest hour makes members wait. */
export const BOTTLENECK_LOAD = 0.85;
/** Below this overall share (with at least 10 observed hours) a device is rarely used. */
export const UNDERUSED_LOAD = 0.15;

/**
 * Hints for the studio: where members queue (bottleneck) and which devices hardly anyone uses.
 * Purely descriptive, based on the busiest weekday hour per device and the overall share.
 */
export function usageInsights(devices: UsageDevice[]): UsageInsight[] {
  const insights: UsageInsight[] = [];
  const byCategory = new Map<string, UsageDevice[]>();
  devices.forEach(device => byCategory.set(device.category, [...(byCategory.get(device.category) ?? []), device]));
  for (const [category, items] of byCategory) {
    const full = items.filter(device => (device.peak_load ?? 0) >= BOTTLENECK_LOAD && device.peak_dow && device.peak_hour != null)
      .sort((a, b) => (b.peak_load ?? 0) - (a.peak_load ?? 0));
    if (!full.length) continue;
    const spare = items.filter(device => !full.includes(device) && (share(device, MIN_OBSERVED_MINUTES * 4) ?? 1) < 0.35);
    const first = full[0];
    const when = `${slotLabel(first.peak_dow!, first.peak_hour!)} zu ${formatShare(first.peak_load ?? null)} belegt`;
    const names = full.map(device => device.name);
    insights.push({
      tone: "warn",
      title: full.length > 1 ? `Engpass bei ${category}: ${names.length} Geräte` : `Engpass: ${first.name}`,
      text: spare.length
        ? `${names.join(", ")} ${full.length > 1 ? "sind" : "ist"} zur Spitzenzeit voll (${when}). Ähnliche Geräte sind dann oft frei: ${spare.slice(0, 3).map(device => device.name).join(", ")}. Auf dem Eingangs-Display und vor Ort darauf hinweisen.`
        : `${names.join(", ")} ${full.length > 1 ? "sind" : "ist"} zur Spitzenzeit voll (${when}) und es gibt kein freies Ausweichgerät dieser Kategorie. Ein zusätzliches ${category}-Gerät prüfen.`,
      devices: full.map(device => device.device_id),
    });
  }
  const rare = devices.filter(device => device.observed_minutes >= 600 && (share(device) ?? 1) < UNDERUSED_LOAD)
    .sort((a, b) => (share(a) ?? 0) - (share(b) ?? 0));
  if (rare.length) insights.push({
    tone: "info",
    title: rare.length > 1 ? `${rare.length} Geräte selten genutzt` : `Selten genutzt: ${rare[0].name}`,
    text: `${rare.slice(0, 4).map(device => `${device.name} (${formatShare(share(device))})`).join(", ")}. Standort, Beschilderung oder Einweisung prüfen, bevor das Gerät ersetzt wird.`,
    devices: rare.map(device => device.device_id),
  });
  return insights;
}

export function demoUsageReport(days: number, now = new Date(), deviceFilter?: string): UsageReport {
  const daysList = Array.from({ length: days }, (_, index) => { const date = new Date(now); date.setDate(date.getDate() - (days - 1 - index)); return date; });
  const isoDow = (date: Date) => ((date.getDay() + 6) % 7) + 1;
  const heat = new Map<string, UsageSlot>();
  const daily = daysList.map(date => {
    const dow = isoDow(date);
    let occupied = 0, observed = 0;
    const lastHour = date.toDateString() === now.toDateString() ? now.getHours() : 22;
    for (let hour = 6; hour <= lastHour; hour++) {
      const load = demoCurve(dow, hour);
      const slotObserved = 60 * demoDevices.length, slotOccupied = slotObserved * load;
      occupied += slotOccupied; observed += slotObserved;
      const key = `${dow}-${hour}`; const cell = heat.get(key) ?? { occupied_minutes: 0, observed_minutes: 0 };
      cell.occupied_minutes += slotOccupied; cell.observed_minutes += slotObserved; heat.set(key, cell);
    }
    return { day: date.toISOString().slice(0, 10), occupied_minutes: Math.round(occupied), observed_minutes: Math.round(observed) };
  });
  const observedPerDevice = daily.reduce((sum, day) => sum + day.observed_minutes, 0) / demoDevices.length;
  const devices = demoDevices.map(([name, category, weight, status], index): UsageDevice => {
    const occupied = Math.round(observedPerDevice * weight * 0.8);
    const sessions = Math.max(1, Math.round(occupied / (category === "Cardio" ? 32 : 14)));
    return { device_id: `demo-device-${index + 1}`, name, category, gym_id: "demo-gym", gym_name: "Gymora Demo Studio", gym_city: "Dietikon", camera_name: category === "Cardio" ? "Cardio · Eingang" : "Kraftbereich · Mitte", status, occupied_minutes: occupied, observed_minutes: Math.round(observedPerDevice), sessions, longest_minutes: category === "Cardio" ? 74 : 38,
      max_minutes: category === "Cardio" ? 30 : 15, peak_load: Math.min(0.98, Number((weight * 1.45).toFixed(3))), peak_dow: 1, peak_hour: category === "Cardio" ? 18 : 19 };
  }).filter(device => !deviceFilter || device.device_id === deviceFilter);
  const scale = deviceFilter ? 1 / demoDevices.length : 1;
  return {
    from: daysList[0].toISOString(), to: now.toISOString(), days,
    devices,
    daily: daily.map(day => ({ ...day, occupied_minutes: Math.round(day.occupied_minutes * scale), observed_minutes: Math.round(day.observed_minutes * scale) })),
    heatmap: [...heat.entries()].map(([key, cell]) => { const [dow, hour] = key.split("-").map(Number); return { dow, hour, occupied_minutes: Math.round(cell.occupied_minutes * scale), observed_minutes: Math.round(cell.observed_minutes * scale) }; }),
  };
}
