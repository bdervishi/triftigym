import type { Lead, LeadFields } from "@/lib/schemas/leads";

export const sourceLabels: Record<LeadFields["source"], string> = { google_maps: "Google Maps", instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", website: "Website", referral: "Empfehlung", other: "Andere" };
export const statusLabels: Record<LeadFields["status"], string> = { new: "Neu", researched: "Recherchiert", contacted: "Kontaktiert", replied: "Antwort erhalten", meeting: "Gespräch geplant", won: "Gewonnen", lost: "Kein Interesse", do_not_contact: "Nicht kontaktieren" };
export const emptyLead: LeadFields = { name: "", city: "", contact_name: "", email: "", phone: "", website: "", source: "google_maps", source_url: "", status: "new", next_follow_up: "", notes: "" };
export function localDate(date = new Date()) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
export function isFollowUpDue(lead: LeadFields, today = localDate()) {
  return Boolean(lead.next_follow_up && lead.next_follow_up <= today && !["won", "lost", "do_not_contact"].includes(lead.status));
}
export function researchLinks(city: string, category: string) {
  const query = `${category.trim() || "Fitnesscenter"} ${city.trim() || "Schweiz"}`;
  return [
    { name: "Google Maps", url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` },
    ...[["Instagram", "instagram.com"], ["Facebook", "facebook.com"], ["LinkedIn", "linkedin.com/company"]].map(([name, domain]) => ({ name, url: `https://www.google.com/search?q=${encodeURIComponent(`site:${domain} ${query}`)}` })),
    { name: "Websuche", url: `https://www.google.com/search?q=${encodeURIComponent(query)}` },
  ];
}
export type OutreachChannel = "email" | "instagram" | "facebook" | "linkedin";
export function outreachDraft(lead: LeadFields, channel: OutreachChannel, sender: string, partnerUrl: string, followUp: boolean) {
  if (["do_not_contact", "lost", "won"].includes(lead.status)) return "";
  const hello = lead.contact_name ? `Hallo ${lead.contact_name}` : `Hallo ${lead.name}-Team`;
  const signature = sender.trim() || "Dein Gymora-Team";
  if (followUp) return `${hello}\n\nich wollte kurz nachfragen, ob eine Gymora-Partnerschaft für ${lead.name} grundsätzlich interessant ist. Gerne erkläre ich euch das Modell in einem kurzen Gespräch. Falls es aktuell nicht passt, genügt eine kurze Rückmeldung.\n\nBeste Grüsse\n${signature}\nGymora · operated by Trifti GmbH`;
  if (channel === "email") return `${hello}\n\nwir bauen mit Gymora ein Netzwerk für Fitness-Mitgliedschaften auf. Mitglieder werden für bestätigte Trainingstage belohnt; Partner-Gyms erhalten digitale Check-ins und einen Überblick über Besuche und Abrechnungen.\n\nIch möchte mit euch besprechen, ob ${lead.name} in ${lead.city} als Partner zu Gymora passt. Hättet ihr Zeit für ein unverbindliches Gespräch von 15 Minuten? Die Konditionen besprechen wir gemeinsam.\n\nMehr zur Partnerschaft: ${partnerUrl}\n\nBeste Grüsse\n${signature}\nGymora · operated by Trifti GmbH\n\nFalls ihr keine weitere Kontaktaufnahme wünscht, gebt mir bitte kurz Bescheid.`;
  return `${hello}, ich bin ${signature === "Dein Gymora-Team" ? "vom Gymora-Team" : `${signature} von Gymora`}. Wir bauen ein Fitness-Netzwerk auf, das Mitglieder fürs regelmässige Training belohnt. Wäre ein kurzer Austausch über eine mögliche Partnerschaft mit ${lead.name} in ${lead.city} interessant? Wer ist bei euch dafür zuständig?\n\nBeste Grüsse\n${signature}`;
}
export function leadsCsv(leads: Lead[]) {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const headers = ["Fitnesscenter", "Ort", "Kontakt", "E-Mail", "Telefon", "Website", "Quelle", "Profil", "Status", "Wiedervorlage", "Zuletzt kontaktiert", "Notizen"];
  const rows = leads.map(l => [l.name,l.city,l.contact_name,l.email,l.phone,l.website,sourceLabels[l.source],l.source_url,statusLabels[l.status],l.next_follow_up,l.last_contacted_at,l.notes]);
  return '\uFEFF' + [headers,...rows].map(row => row.map(cell).join(";")).join("\r\n");
}
