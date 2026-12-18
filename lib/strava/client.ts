import { STRAVA_API, STRAVA_REVOKE_URL, STRAVA_TOKEN_URL, type StravaConfig } from "@/lib/strava/config";

// The few Strava calls the export needs: token exchange and refresh, creating an activity, revoking access.

export type Fetch = typeof fetch;

export class StravaError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export type StravaGrant = { athleteId: number; scope: string; accessToken: string; refreshToken: string; expiresAt: Date };

async function tokenRequest(config: StravaConfig, fields: Record<string, string>, http: Fetch): Promise<StravaGrant & { scope: string }> {
  const response = await http(STRAVA_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...fields }),
    cache: "no-store",
  });
  if (!response.ok) throw new StravaError(response.status, "token_request_failed");
  const body = await response.json() as { access_token?: string; refresh_token?: string; expires_at?: number; scope?: string; athlete?: { id?: number } };
  if (!body.access_token || !body.refresh_token || typeof body.expires_at !== "number") throw new StravaError(502, "token_response_invalid");
  return {
    athleteId: Number(body.athlete?.id ?? 0),
    scope: body.scope ?? "",
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: new Date(body.expires_at * 1000),
  };
}

/** Exchanges the one-time code from the OAuth redirect. */
export async function exchangeCode(config: StravaConfig, code: string, http: Fetch = fetch): Promise<StravaGrant> {
  const grant = await tokenRequest(config, { code, grant_type: "authorization_code" }, http);
  if (!Number.isSafeInteger(grant.athleteId) || grant.athleteId <= 0) throw new StravaError(502, "athlete_missing");
  return grant;
}

/** New access token; Strava may return a new refresh token, which replaces the old one at once. */
export function refreshTokens(config: StravaConfig, refreshToken: string, http: Fetch = fetch) {
  return tokenRequest(config, { refresh_token: refreshToken, grant_type: "refresh_token" }, http);
}

/** Creates a manual activity. Resolves on 201; throws StravaError with the status otherwise. */
export async function createActivity(accessToken: string, fields: Record<string, string>, http: Fetch = fetch): Promise<void> {
  const response = await http(`${STRAVA_API}/activities`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
    cache: "no-store",
  });
  if (response.status !== 201) throw new StravaError(response.status, "create_activity_failed");
}

/** Revokes the app's access for this athlete (refresh token revokes its access tokens too). */
export async function revokeToken(config: StravaConfig, token: string, http: Fetch = fetch): Promise<boolean> {
  const response = await http(STRAVA_REVOKE_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ token, token_type_hint: "refresh_token" }),
    cache: "no-store",
  });
  return response.ok;
}
