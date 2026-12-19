import { z } from "zod";

export const WEEKDAYS = [["mon", "Montag"], ["tue", "Dienstag"], ["wed", "Mittwoch"], ["thu", "Donnerstag"], ["fri", "Freitag"], ["sat", "Samstag"], ["sun", "Sonntag"]] as const;
export type Weekday = typeof WEEKDAYS[number][0];

const RANGE = "([01][0-9]|2[0-3]):[0-5][0-9]-(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)";
/** One or two time ranges per day, e.g. "06:00-22:00" or "08:00-12:00, 14:00-18:00"; same rule as valid_opening_hours (0028). */
export const HOURS_PATTERN = new RegExp(`^${RANGE}(, ${RANGE})?$`);

/** Accepts "6:00 – 22:00", "06.00-22.00" and similar spellings and returns the stored form, or null if unreadable. */
export function normaliseHours(value: string): string | null {
  const text = value.trim();
  if (!text) return "";
  const ranges = text.split(/\s*[,;/]\s*|\s+und\s+/i).filter(Boolean).map(part => {
    const match = /^(\d{1,2})[:.]?(\d{2})?\s*(?:-|–|—|bis)\s*(\d{1,2})[:.]?(\d{2})?$/i.exec(part.replace(/\s*uhr/gi, ""));
    if (!match) return null;
    const pad = (h: string, m?: string) => `${h.padStart(2, "0")}:${m ?? "00"}`;
    return `${pad(match[1], match[2])}-${pad(match[3], match[4])}`;
  });
  if (ranges.some(range => range === null) || ranges.length > 2) return null;
  const joined = ranges.join(", ");
  return HOURS_PATTERN.test(joined) ? joined : null;
}

const optional = (max: number) => z.string().trim().max(max).optional().default("");
export const gymProfileSchema = z.object({
  gymId: z.guid(),
  description: optional(2000),
  address: z.string().trim().min(3, "Bitte die Strasse mit Hausnummer angeben.").max(200),
  postalCode: z.string().trim().regex(/^\d{4}$/, "Die Postleitzahl hat vier Ziffern."),
  city: z.string().trim().min(2, "Bitte den Ort angeben.").max(100),
  phone: optional(30).refine(value => !value || /^\+?[0-9 ()/-]{6,30}$/.test(value), "Bitte eine gültige Telefonnummer angeben."),
  website: optional(210).refine(value => !value || /^https:\/\/[^\s<>"]{3,200}$/.test(value), "Die Website muss mit https:// beginnen."),
  openingHours: z.partialRecord(z.enum(WEEKDAYS.map(([key]) => key) as [Weekday, ...Weekday[]]), z.string().max(40)).default({}),
}).strict();
export type GymProfileInput = z.input<typeof gymProfileSchema>;

/** Normalises the hours of each day; returns the stored object or the first day that could not be read. */
export function openingHoursFor(input: Partial<Record<Weekday, string>>): { hours: Partial<Record<Weekday, string>> } | { invalidDay: string } {
  const hours: Partial<Record<Weekday, string>> = {};
  for (const [key, label] of WEEKDAYS) {
    const value = normaliseHours(input[key] ?? "");
    if (value === null) return { invalidDay: label };
    if (value) hours[key] = value;
  }
  return { hours };
}
