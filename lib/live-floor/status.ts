// Traffic light for the Live Floor, the entrance screen and the zone editor.
// green = free, red = in use, yellow = in use longer than the device's limit ("Sollte bald frei werden")
// or the person just left ("Wird gerade frei"), grey = no camera data.

export type Occupancy = "available" | "occupied" | "clearing" | "offline";
export type Light = "green" | "red" | "yellow" | "grey";
export type LightState = "free" | "busy" | "overdue" | "clearing" | "offline";
export type LightInput = { occupancy: Occupancy; occupied_since?: string | null; max_minutes?: number | null };
export type DeviceLight = { light: Light; state: LightState; label: string; minutes: number | null };

export const LIGHT_LABEL: Record<LightState, string> = {
  free: "Frei",
  busy: "Belegt",
  overdue: "Sollte bald frei werden",
  clearing: "Wird gerade frei",
  offline: "Keine Kameradaten",
};

export function minutesSince(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const started = Date.parse(iso);
  if (Number.isNaN(started)) return null;
  return Math.max(0, Math.floor((now - started) / 60_000));
}

export function deviceLight(device: LightInput, now: number): DeviceLight {
  switch (device.occupancy) {
    case "available": return { light: "green", state: "free", label: LIGHT_LABEL.free, minutes: null };
    case "clearing": return { light: "yellow", state: "clearing", label: LIGHT_LABEL.clearing, minutes: null };
    case "occupied": {
      const minutes = minutesSince(device.occupied_since, now);
      const overdue = Boolean(device.max_minutes && minutes !== null && minutes >= device.max_minutes);
      return overdue
        ? { light: "yellow", state: "overdue", label: LIGHT_LABEL.overdue, minutes }
        : { light: "red", state: "busy", label: LIGHT_LABEL.busy, minutes };
    }
    default: return { light: "grey", state: "offline", label: LIGHT_LABEL.offline, minutes: null };
  }
}

/** "seit 4 Min.", "seit 1 Std. 5 Min.", "gerade eben" */
export function formatSince(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `seit ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `seit ${hours} Std. ${rest} Min.` : `seit ${hours} Std.`;
}

export function lightCounts(devices: LightInput[], now: number) {
  return devices.reduce((counts, device) => {
    counts[deviceLight(device, now).light]++;
    return counts;
  }, { green: 0, red: 0, yellow: 0, grey: 0 } as Record<Light, number>);
}

/** After this long without an answer from the server nobody knows whether a device is still free. */
export const STALE_AFTER_MS = 30_000;

/** Devices to show while the connection is down: the last values for a moment, then "Keine Kameradaten". */
export function withoutConnection<T extends LightInput>(devices: T[], loadedAt: number | null, now: number): T[] {
  if (loadedAt !== null && now - loadedAt < STALE_AFTER_MS) return devices;
  return devices.map(device => device.occupancy === "offline" ? device : { ...device, occupancy: "offline" as const, occupied_since: null });
}

/** Suggested limit when a device is created: cardio sessions run longer than a strength station. */
export function suggestedMaxMinutes(category: string): number | null {
  const value = category.toLowerCase();
  if (/(cardio|ausdauer|laufband|bike|rad|rudern|crosstrainer|stepper)/.test(value)) return 30;
  if (/(kraft|strength|freihantel|hantel|maschine|kabel|bank|rack)/.test(value)) return 15;
  return null;
}
