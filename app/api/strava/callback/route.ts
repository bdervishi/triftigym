import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { exchangeCode } from "@/lib/strava/client";
import { appBaseUrl, STRAVA_CONSENT_VERSION, STRAVA_SCOPE, stravaConfig } from "@/lib/strava/config";
import { encryptTokens, verifyState } from "@/lib/strava/crypto";

// Strava sends the member back here after the authorization page. The signed state says who connects and with
// which consent; it works without the browser session too (the Gymora app may finish the login in the system
// browser). When a session is present it must be the same member.
export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const back = (result: string) => NextResponse.redirect(`${appBaseUrl(request)}/member/profile?strava=${result}#strava`, { status: 303 });
  const config = stravaConfig();
  if (!config) return back("not_configured");
  const state = verifyState(params.get("state") ?? "", config.clientSecret);
  if (!state || state.consent !== STRAVA_CONSENT_VERSION) return back("expired");
  if (params.get("error")) return back("denied");
  const code = params.get("code");
  const granted = (params.get("scope") ?? "").split(/[ ,]+/);
  if (!code) return back("denied");
  if (!granted.includes(STRAVA_SCOPE)) return back("scope_missing");

  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user && user.id !== state.user) return back("other_account");

  try {
    const grant = await exchangeCode(config, code);
    if (!grant.scope.split(/[ ,]+/).includes(STRAVA_SCOPE)) return back("scope_missing");
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("strava_connections").upsert({
      user_id: state.user,
      athlete_id: grant.athleteId,
      scope: grant.scope.slice(0, 200),
      token_ciphertext: encryptTokens({ access_token: grant.accessToken, refresh_token: grant.refreshToken }, config.tokenKey),
      expires_at: grant.expiresAt.toISOString(),
      consent_version: state.consent,
      only_me: state.onlyMe,
      connected_at: new Date().toISOString(),
      last_sync_at: null,
      last_error: null,
    }, { onConflict: "user_id" });
    if (error) {
      // The same Strava account is already linked to another Gymora account.
      if (error.code === "23505") return back("athlete_in_use");
      throw new Error(error.message);
    }
    return back("connected");
  } catch (error) {
    console.error("strava.connect_failed", { message: error instanceof Error ? error.message : "unknown" });
    return back("failed");
  }
}
