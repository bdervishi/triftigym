import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { QR_REFRESH_SECONDS, QR_VALID_SECONDS } from "@/lib/domain/billing";
import { formatShortCode, generateShortCode } from "@/lib/domain/gym-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "private, no-store" };
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);

/**
 * Review accounts (Google Play, App Store) get the current check-in code of the test gym in the app, so a reviewer
 * can check in and out without being in a gym. Everyone else gets { reviewer: false } and no code is issued.
 */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const admin = createAdminSupabaseClient();
    const { data: review, error: reviewError } = await admin.from("review_accounts").select("user_id").eq("user_id", user.id).maybeSingle();
    if (reviewError) {
      if (MISSING.has(reviewError.code ?? "")) return NextResponse.json({ reviewer: false }, { headers: NO_STORE });
      throw reviewError;
    }
    if (!review) return NextResponse.json({ reviewer: false }, { headers: NO_STORE });

    const shortCode = generateShortCode();
    const validUntil = new Date(Date.now() + QR_VALID_SECONDS * 1000).toISOString();
    const { data, error } = await admin.rpc("issue_review_checkin_code", { p_user: user.id, p_plain_token: randomBytes(32).toString("base64url"), p_short_code: shortCode, p_valid_until: validUntil });
    if (error) {
      if (error.message === "test_gym_missing") return NextResponse.json({ reviewer: true, error: "test_gym_missing" }, { status: 409, headers: NO_STORE });
      if (error.message === "not_reviewer") return NextResponse.json({ reviewer: false }, { headers: NO_STORE });
      throw error;
    }
    const gym = (data ?? {}) as { gym_name?: string; location_name?: string };
    return NextResponse.json({ reviewer: true, code: formatShortCode(shortCode), validUntil, refreshAfterSeconds: QR_REFRESH_SECONDS, gymName: gym.gym_name ?? "Gymora Testgym", locationName: gym.location_name ?? null }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "code_failed" }, { status: 503, headers: NO_STORE });
  }
}
