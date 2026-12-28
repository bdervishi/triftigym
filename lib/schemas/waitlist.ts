import { z } from "zod";

/** Wording of the consent on the form, stored with every entry. Change it with every new wording. */
export const WAITLIST_CONSENT_VERSION = "2026-12-28";
export const WAITLIST_CONSENT = "Gymora darf mir E-Mails zum Start in Zürich schicken, höchstens eine pro Monat. Abmelden kann ich mich jederzeit.";

/** Where somebody comes from (?von=reddit); anything unusual counts as "direkt". */
export const waitlistSource = (value: unknown, fallback = "direkt") => {
  const text = String(value ?? "").trim().toLowerCase();
  return /^[a-z0-9-]{1,30}$/.test(text) ? text : fallback;
};

export const joinWaitlistSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  postalCode: z.string().trim().regex(/^[1-9]\d{3}$/),
  wish: z.string().trim().max(120).default(""),
  source: z.string().max(40).default("direkt"),
  consent: z.literal(true),
  /** Hidden field: people leave it empty, simple bots fill it in. */
  website: z.string().max(200).default(""),
}).strict();
export const waitlistTokenSchema = z.object({ token: z.guid() }).strict();
