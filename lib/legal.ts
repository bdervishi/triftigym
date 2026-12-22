// Operator details for the privacy notice and the account deletion page.
// address and email stay null until Trifti confirms them; the pages then show a visible placeholder.
export const OPERATOR = {
  name: "Trifti GmbH",
  /** Registered address as in the commercial register, e.g. "Musterstrasse 1, 8000 Zürich". */
  address: null as string | null,
  /** Contact for privacy requests and support, e.g. "datenschutz@…". */
  email: null as string | null,
  /** Supabase project region (database, login, files). */
  dataRegion: "Zürich, Schweiz",
  /** Vercel function region. */
  serverRegion: "Frankfurt, Deutschland",
};

export const PRIVACY_UPDATED = "22. Dezember 2026";
export const operatorComplete = () => Boolean(OPERATOR.address && OPERATOR.email);
