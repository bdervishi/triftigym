import { NextResponse } from "next/server";
import { cronAuthorised } from "@/lib/cron-auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { stravaConfig } from "@/lib/strava/config";
import { syncStravaUser } from "@/lib/strava/sync";

// Catch-up for the Strava export, called hourly by .github/workflows/strava-sync.yml with
// "Authorization: Bearer $CRON_SECRET". Trainings normally go to Strava right after the check-out; this run picks
// up what failed then. Longest-waiting members first; stops when Strava's rate limit is reached.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MEMBERS_PER_RUN = 50;

async function run(request: Request) {
  if (!cronAuthorised(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const config = stravaConfig();
  if (!config) return NextResponse.json({ skipped: "strava_not_configured" });
  const admin = createAdminSupabaseClient();
  const { data, error } = await admin.from("strava_connections").select("user_id").order("last_sync_at", { ascending: true, nullsFirst: true }).limit(MEMBERS_PER_RUN);
  if (error) {
    console.error("strava.cron_list_failed", { message: error.message });
    return NextResponse.json({ error: "strava_failed" }, { status: 500 });
  }
  let members = 0, exported = 0, disconnected = 0;
  for (const { user_id } of (data ?? []) as Array<{ user_id: string }>) {
    try {
      const outcome = await syncStravaUser(user_id, { admin, config });
      members += 1;
      if (outcome.status === "done" || outcome.status === "stopped") exported += outcome.exported;
      if (outcome.status === "disconnected") disconnected += 1;
      if (outcome.status === "stopped" && outcome.reason === "rate_limited") break;
    } catch (failure) {
      console.error("strava.cron_member_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    }
  }
  return NextResponse.json({ members, exported, disconnected });
}

export const GET = run;
export const POST = run;
