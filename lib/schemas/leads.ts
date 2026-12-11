import { z } from "zod";

export const leadSources = ["google_maps", "instagram", "facebook", "linkedin", "website", "referral", "other"] as const;
export const leadStatuses = ["new", "researched", "contacted", "replied", "meeting", "won", "lost", "do_not_contact"] as const;
const webUrl = z.string().trim().max(1000).refine(value => {
  if (!value) return true;
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password; } catch { return false; }
}, "Bitte eine vollständige http(s)-Adresse eingeben.");
const date = z.string().refine(value => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value), "Ungültiges Datum.");
export const leadFields = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(120),
  contact_name: z.string().trim().max(120),
  email: z.union([z.literal(""), z.string().trim().email().max(254)]),
  phone: z.string().trim().max(50),
  website: webUrl,
  source: z.enum(leadSources),
  source_url: webUrl,
  status: z.enum(leadStatuses),
  next_follow_up: date,
  notes: z.string().trim().max(5000),
}).strict();
export const createLeadSchema = leadFields;
export const updateLeadSchema = leadFields.extend({
  id: z.string().uuid(),
  expected_updated_at: z.string().datetime({ offset: true }),
  mark_contacted: z.boolean().optional().default(false),
}).strict().refine(value => !value.mark_contacted || value.status === "contacted", "Kontakt kann nur mit Status Kontaktiert gespeichert werden.");
export type LeadFields = z.infer<typeof leadFields>;
export type Lead = LeadFields & { id: string; updated_at: string; created_at: string; last_contacted_at: string | null };
