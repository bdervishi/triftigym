// Operator details for the legal notice, the terms, the privacy notice and the account deletion page.
export const OPERATOR = {
  name: "Trifti GmbH",
  /** Registered address as in the commercial register (Zefix, checked on 22 December 2026). */
  address: "Spitzwiesenstrasse 1, 8957 Spreitenbach" as string | null,
  /** Contact for members, authorities and privacy requests. Must be a mailbox that somebody reads. */
  email: "info@gymora.ch" as string | null,
  uid: "CHE-490.435.667",
  register: "Handelsregister des Kantons Aargau",
  /** Supabase project region (database, login, files). */
  dataRegion: "Zürich, Schweiz",
  /** Vercel function region. */
  serverRegion: "Frankfurt, Deutschland",
};

export const PRIVACY_UPDATED = "23. Dezember 2026";
export const operatorComplete = () => Boolean(OPERATOR.address && OPERATOR.email);

/** Version of the member terms (/agb). Stored with every new subscription; change it with every new wording. */
export const TERMS_VERSION = "2026-12-22";
export const TERMS_UPDATED = "22. Dezember 2026";
/** True until a lawyer has checked the terms: the page then shows a draft notice. */
export const TERMS_DRAFT = true;
export const MINIMUM_AGE = 16;
/** Months the reward balance stays usable after a subscription has ended (migration 0034). */
export const BALANCE_VALID_MONTHS = 12;
