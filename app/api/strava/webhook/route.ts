import { after, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { refreshTokens, StravaError } from "@/lib/strava/client";
import { stravaConfig } from "@/lib/strava/config";
import { decryptTokens, encryptTokens } from "@/lib/strava/crypto";
import { forgetStrava } from "@/lib/strava/sync";

// Strava webhook (one subscription per app, see README). Gymora only acts on "athlete revoked access":
// it forgets the connection. Activity events are ignored: Gymora reads no activities.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const same = (a: string, b: string) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Subscription check: echo hub.challenge when the verify token matches. */
export async function GET(request: Request) {
  const config = stravaConfig();
  const params = new URL(request.url).searchParams;
  const token = params.get("hub.verify_token") ?? "";
  const challenge = params.get("hub.challenge") ?? "";
  if (!config?.webhookVerifyToken || params.get("hub.mode") !== "subscribe" || !challenge || !same(token, config.webhookVerifyToken)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return NextResponse.json({ "hub.challenge": challenge });
}

type Event = { object_type?: string; object_id?: number; owner_id?: number; updates?: Record<string, unknown> };

/**
 * The event is not signed, so Gymora checks it with Strava before forgetting anything: a refresh with the stored
 * token fails only when access is really gone. Strava wants a 200 within two seconds; the check runs afterwards.
 */
export async function POST(request: Request) {
  const event = await request.json().catch(() => null) as Event | null;
  const config = stravaConfig();
  const athleteId = Number(event?.owner_id ?? event?.object_id ?? 0);
  if (config && event?.object_type === "athlete" && String(event.updates?.authorized) === "false" && Number.isSafeInteger(athleteId) && athleteId > 0) {
    after(async () => {
      try {
        const admin = createAdminSupabaseClient();
        const { data } = await admin.from("strava_connections").select("user_id,token_ciphertext").eq("athlete_id", athleteId).maybeSingle();
        const connection = data as { user_id: string; token_ciphertext: string } | null;
        if (!connection) return;
        const tokens = decryptTokens(connection.token_ciphertext, config.tokenKey);
        if (!tokens) { await forgetStrava(admin, connection.user_id); return; }
        try {
          const grant = await refreshTokens(config, tokens.refresh_token);
          // Still authorised: the event was not genuine. Keep the connection with the fresh tokens.
          await admin.from("strava_connections").update({
            token_ciphertext: encryptTokens({ access_token: grant.accessToken, refresh_token: grant.refreshToken }, config.tokenKey),
            expires_at: grant.expiresAt.toISOString(),
          }).eq("user_id", connection.user_id);
        } catch (error) {
          if (error instanceof StravaError && (error.status === 400 || error.status === 401)) await forgetStrava(admin, connection.user_id);
          else throw error;
        }
      } catch (error) {
        console.error("strava.webhook_failed", { message: error instanceof Error ? error.message : "unknown" });
      }
    });
  }
  return NextResponse.json({ ok: true });
}
