import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { toStravaActivity, type StravaPendingRow } from "@/lib/strava/activity";
import { createActivity, refreshTokens, revokeToken, StravaError, type Fetch } from "@/lib/strava/client";
import { STRAVA_CONSENT_VERSION, stravaConfig, type StravaConfig } from "@/lib/strava/config";
import { decryptTokens, encryptTokens } from "@/lib/strava/crypto";

// Server-side export of a member's completed trainings to Strava. Runs with the service role: the tokens are
// in a table members cannot read. Each training is claimed before it is posted, so two runs never post it twice.

type Admin = ReturnType<typeof createAdminSupabaseClient>;
type Connection = { user_id: string; athlete_id: number; token_ciphertext: string; expires_at: string; only_me: boolean; consent_version: string };

export type StravaSyncOutcome =
  | { status: "not_connected" }
  | { status: "consent_outdated" }
  | { status: "disconnected" }
  | { status: "done"; exported: number }
  | { status: "stopped"; exported: number; reason: "rate_limited" | "strava_error" | "token_unreadable" };

const BATCH = 20;
/** Refresh when the access token has less than an hour left (Strava returns the same token before that). */
const REFRESH_MARGIN_MS = 60 * 60 * 1000;

export type SyncDeps = { admin: Admin; config: StravaConfig; http?: Fetch; now?: () => number };

async function loadConnection(admin: Admin, userId: string): Promise<Connection | null> {
  const { data, error } = await admin.from("strava_connections").select("user_id,athlete_id,token_ciphertext,expires_at,only_me,consent_version").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`strava connection read failed: ${error.message}`);
  return (data as Connection | null) ?? null;
}

/** Removes everything Gymora keeps about this member's Strava connection. */
export async function forgetStrava(admin: Admin, userId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("strava_forget", { p_user: userId });
  if (error) throw new Error(`strava forget failed: ${error.message}`);
  return data === true;
}

async function note(admin: Admin, userId: string, fields: { last_sync_at?: string; last_error?: string | null }) {
  await admin.from("strava_connections").update(fields).eq("user_id", userId);
}

/**
 * A valid access token, refreshed and stored when needed. Null when Strava no longer accepts the refresh token:
 * the member revoked access in Strava, so the connection is forgotten.
 */
async function accessToken(deps: SyncDeps, connection: Connection): Promise<string | null | "unreadable"> {
  const tokens = decryptTokens(connection.token_ciphertext, deps.config.tokenKey);
  if (!tokens) return "unreadable";
  const now = (deps.now ?? Date.now)();
  if (Date.parse(connection.expires_at) - now > REFRESH_MARGIN_MS) return tokens.access_token;
  try {
    const grant = await refreshTokens(deps.config, tokens.refresh_token, deps.http);
    await deps.admin.from("strava_connections").update({
      token_ciphertext: encryptTokens({ access_token: grant.accessToken, refresh_token: grant.refreshToken }, deps.config.tokenKey),
      expires_at: grant.expiresAt.toISOString(),
    }).eq("user_id", connection.user_id);
    return grant.accessToken;
  } catch (error) {
    if (error instanceof StravaError && (error.status === 400 || error.status === 401)) {
      await forgetStrava(deps.admin, connection.user_id);
      return null;
    }
    throw error;
  }
}

export async function syncStravaUser(userId: string, deps: SyncDeps): Promise<StravaSyncOutcome> {
  const connection = await loadConnection(deps.admin, userId);
  if (!connection) return { status: "not_connected" };
  // A changed consent text needs a new connection before anything else goes to Strava.
  if (connection.consent_version !== STRAVA_CONSENT_VERSION) return { status: "consent_outdated" };
  const token = await accessToken(deps, connection);
  if (token === null) return { status: "disconnected" };
  if (token === "unreadable") {
    await note(deps.admin, userId, { last_error: "token_unreadable" });
    return { status: "stopped", exported: 0, reason: "token_unreadable" };
  }
  const { data, error } = await deps.admin.rpc("strava_pending_trainings", { p_user: userId, p_limit: BATCH });
  if (error) throw new Error(`strava pending trainings failed: ${error.message}`);
  let exported = 0;
  for (const row of (data ?? []) as StravaPendingRow[]) {
    const claim = await deps.admin.rpc("strava_claim_export", { p_user: userId, p_checkin_id: row.id });
    if (claim.error) throw new Error(`strava claim failed: ${claim.error.message}`);
    if (claim.data !== true) continue;
    try {
      await createActivity(token, toStravaActivity(row, connection.only_me), deps.http);
    } catch (failure) {
      await deps.admin.rpc("strava_finish_export", { p_user: userId, p_checkin_id: row.id, p_done: false });
      const status = failure instanceof StravaError ? failure.status : 0;
      if (status === 401) {
        await forgetStrava(deps.admin, userId);
        return { status: "disconnected" };
      }
      const reason = status === 429 ? "rate_limited" : "strava_error";
      await note(deps.admin, userId, { last_sync_at: new Date((deps.now ?? Date.now)()).toISOString(), last_error: status ? `strava_${status}` : "strava_unreachable" });
      return { status: "stopped", exported, reason };
    }
    await deps.admin.rpc("strava_finish_export", { p_user: userId, p_checkin_id: row.id, p_done: true });
    exported += 1;
  }
  await note(deps.admin, userId, { last_sync_at: new Date((deps.now ?? Date.now)()).toISOString(), last_error: null });
  return { status: "done", exported };
}

/** Disconnect: revoke Gymora's access in Strava (best effort), then forget everything. */
export async function disconnectStrava(userId: string, deps: SyncDeps): Promise<boolean> {
  const connection = await loadConnection(deps.admin, userId);
  if (connection) {
    const tokens = decryptTokens(connection.token_ciphertext, deps.config.tokenKey);
    if (tokens) await revokeToken(deps.config, tokens.refresh_token, deps.http).catch(() => false);
  }
  return forgetStrava(deps.admin, userId);
}

/** For triggers that must never fail their caller (checkout, cron): no config, no connection or an error is quiet. */
export async function syncStravaQuietly(userId: string): Promise<StravaSyncOutcome | null> {
  const config = stravaConfig();
  if (!config) return null;
  try {
    return await syncStravaUser(userId, { admin: createAdminSupabaseClient(), config });
  } catch (error) {
    console.error("strava.sync_failed", { message: error instanceof Error ? error.message : "unknown" });
    return null;
  }
}
