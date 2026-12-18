// Strava export (phase 5): settings and the consent version. Server only: the secrets never reach the browser.
// Without STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_TOKEN_KEY the feature stays switched off.

export const STRAVA_CONSENT_VERSION = "2026-12-18";
/** Only what the export needs: create activities. Gymora reads no activities. */
export const STRAVA_SCOPE = "activity:write";
export const STRAVA_AUTHORIZE_URL = "https://www.strava.com/oauth/authorize";
export const STRAVA_TOKEN_URL = "https://www.strava.com/oauth/token";
export const STRAVA_REVOKE_URL = "https://www.strava.com/oauth/revoke";
export const STRAVA_API = "https://www.strava.com/api/v3";
/** Swiss gyms: activity start times go to Strava as local Zurich time. */
export const STRAVA_TIME_ZONE = "Europe/Zurich";

export type StravaConfig = {
  clientId: string;
  clientSecret: string;
  /** 32 bytes, base64: encrypts the stored tokens (AES-256-GCM). */
  tokenKey: Buffer;
  /** Optional: answers Strava's webhook subscription check. */
  webhookVerifyToken: string | null;
};

export function stravaConfig(): StravaConfig | null {
  const clientId = process.env.STRAVA_CLIENT_ID?.trim();
  const clientSecret = process.env.STRAVA_CLIENT_SECRET?.trim();
  const rawKey = process.env.STRAVA_TOKEN_KEY?.trim();
  if (!clientId || !/^\d+$/.test(clientId) || !clientSecret || !rawKey) return null;
  const tokenKey = Buffer.from(rawKey, "base64");
  if (tokenKey.length !== 32) return null;
  const verify = process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim();
  return { clientId, clientSecret, tokenKey, webhookVerifyToken: verify && verify.length >= 16 ? verify : null };
}

/** Public base URL of the app, for the OAuth redirect. */
export function appBaseUrl(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  return configured || new URL(request.url).origin;
}
