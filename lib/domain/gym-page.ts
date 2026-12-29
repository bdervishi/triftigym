import { WEEKDAYS, type Weekday } from "@/lib/domain/gym-profile";

/** What a studio offers, in the order shown to members. Keys are stored in gyms.amenities (migration 0033). */
export const AMENITIES = [
  ["free_weights", "Freihanteln"], ["machines", "Kraftgeräte"], ["cardio", "Cardiogeräte"], ["functional", "Functional-Bereich"],
  ["stretching", "Dehnbereich"], ["courses", "Gruppenkurse"], ["personal_training", "Personal Training"], ["women_area", "Frauenbereich"],
  ["showers", "Duschen"], ["lockers", "Schliessfächer"], ["sauna", "Sauna"], ["pool", "Schwimmbad"], ["towels", "Handtücher"],
  ["drinks", "Getränke"], ["wifi", "WLAN"], ["air_conditioning", "Klimaanlage"], ["parking", "Parkplätze"], ["bike_parking", "Veloständer"],
  ["wheelchair", "Rollstuhlgängig"], ["child_care", "Kinderbetreuung"], ["unstaffed_hours", "Training auch ohne Personal"],
] as const;
export type Amenity = typeof AMENITIES[number][0];
export const AMENITY_KEYS = AMENITIES.map(([key]) => key) as [Amenity, ...Amenity[]];

export const GYM_PHOTO_BUCKET = "gym-photos";
export const MAX_GYM_PHOTOS = 8;

export type GymPhoto = { id: string; url: string | null; cover: boolean };
export type GymPage = {
  id: string; name: string; description: string; address: string; postalCode: string; city: string; phone: string; website: string;
  openingHours: Partial<Record<Weekday, string>>; amenities: string[]; photos: GymPhoto[]; devices: { category: string; count: number }[];
  /** Address of the published 360° tour. */ tour?: string | null;
};

export const amenityLabels = (keys: readonly string[]) => AMENITIES.filter(([key]) => keys.includes(key)).map(([, label]) => label);
/** gym_devices starts with the category "strength"; everything else is stored in German. */
export const deviceCategory = (category: string) => (category === "strength" ? "Kraft" : category);

export const mapsUrl = (gym: Pick<GymPage, "name" | "address" | "postalCode" | "city">) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([gym.name, gym.address, `${gym.postalCode} ${gym.city}`.trim()].filter(Boolean).join(", "))}`;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Weekday index (0 = Monday) and minute of the day in Switzerland, whatever time zone the device is in. */
export function swissTime(now: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map(part => [part.type, part.value]));
  return { day: WEEKDAYS.findIndex(([key]) => key === parts.weekday.toLowerCase()), minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** "Jetzt geöffnet" with the closing time, or when the studio opens next; null without any opening hours. */
export function openStatus(hours: Partial<Record<Weekday, string>>, now: Date): { open: boolean; text: string } | null {
  const { day, minute } = swissTime(now);
  // Ranges of yesterday (may run past midnight), today and the next seven days, in minutes from today 00:00.
  const ranges = Array.from({ length: 9 }, (_, index) => index - 1).flatMap(offset => {
    const [key, label] = WEEKDAYS[(day + offset + 7) % 7];
    return (hours[key] ?? "").split(", ").filter(Boolean).map(range => {
      const [from, to] = range.split("-");
      const start = minutes(from), end = minutes(to);
      return { from, to, label, offset, start: start + offset * 1440, end: (end > start ? end : end + 1440) + offset * 1440 };
    });
  });
  if (!ranges.length) return null;
  const current = ranges.find(range => range.start <= minute && minute < range.end);
  if (current) {
    // Midnight to midnight, day after day: there is no closing time to show.
    let end = current.end;
    for (let next = ranges.find(range => range.start === end); next; next = ranges.find(range => range.start === end)) end = next.end;
    if (end >= 7 * 1440) return { open: true, text: "Rund um die Uhr geöffnet" };
    const last = ranges.find(range => range.end === end)!;
    return { open: true, text: end - minute < 1440 ? `Jetzt geöffnet, bis ${last.to} Uhr` : "Jetzt geöffnet" };
  }
  const next = ranges.find(range => range.start > minute);
  if (!next) return { open: false, text: "Jetzt geschlossen" };
  const when = next.offset === 0 ? "heute" : next.offset === 1 ? "morgen" : `am ${next.label}`;
  return { open: false, text: `Jetzt geschlossen, öffnet ${when} um ${next.from} Uhr` };
}
