/** Device utilisation (Auslastung): types and pure helpers for the usage pages and the member hint. */

export type DeviceStatus = "available" | "occupied" | "clearing" | "offline";
export type UsageDevice = {
  device_id: string; name: string; category: string;
  gym_id: string; gym_name: string; gym_city: string | null; camera_name: string | null;
  status: DeviceStatus;
  occupied_minutes: number; observed_minutes: number; sessions: number; longest_minutes: number;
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
    return { device_id: `demo-device-${index + 1}`, name, category, gym_id: "demo-gym", gym_name: "Gymora Demo Studio", gym_city: "Dietikon", camera_name: category === "Cardio" ? "Cardio · Eingang" : "Kraftbereich · Mitte", status, occupied_minutes: occupied, observed_minutes: Math.round(observedPerDevice), sessions, longest_minutes: category === "Cardio" ? 74 : 38 };
  }).filter(device => !deviceFilter || device.device_id === deviceFilter);
  const scale = deviceFilter ? 1 / demoDevices.length : 1;
  return {
    from: daysList[0].toISOString(), to: now.toISOString(), days,
    devices,
    daily: daily.map(day => ({ ...day, occupied_minutes: Math.round(day.occupied_minutes * scale), observed_minutes: Math.round(day.observed_minutes * scale) })),
    heatmap: [...heat.entries()].map(([key, cell]) => { const [dow, hour] = key.split("-").map(Number); return { dow, hour, occupied_minutes: Math.round(cell.occupied_minutes * scale), observed_minutes: Math.round(cell.observed_minutes * scale) }; }),
  };
}
