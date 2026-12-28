import { safeRedirectPath } from "@/lib/safe-redirect";

export type AuthPurpose = "member" | "studio" | "checkin";
type Query = Record<string, string | string[] | undefined>;
const text = (value: string | string[] | undefined) => typeof value === "string" ? value : null;

/** What the address of the login or sign-up page says: where to go afterwards, and why the person is here. */
export function authContext(query: Query) {
  const next = safeRedirectPath(text(query.next), "");
  const purpose: AuthPurpose = next.startsWith("/partners") ? "studio" : /^\/member\/activity\?(.*&)?code=/.test(next) ? "checkin" : "member";
  return { next, purpose, reset: query.mode === "reset", linkFailed: query.error === "callback" };
}

/** Link between the pages that keeps the target. */
export const authLink = (path: "/login" | "/registrieren", next: string) => next ? `${path}?next=${encodeURIComponent(next)}` : path;
