import { NextResponse } from "next/server";
import { cronAuthorised } from "@/lib/cron-auth";
import { expireRewardBalances, sendOpenMemberMails } from "@/lib/member-mails";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

// Sends member mails that the Stripe webhook could not send at once, and lets reward balances lapse 12 months after
// the last subscription ended. Called every 15 minutes by
// .github/workflows/camera-health.yml with "Authorization: Bearer $CRON_SECRET".
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET) return NextResponse.json({ error: "cron_not_configured" }, { status: 503, headers: noStore });
  if (!cronAuthorised(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const db = createAdminSupabaseClient();
  const mails = await sendOpenMemberMails(db, 20);
  return NextResponse.json({ ...mails, expired: await expireRewardBalances(db) }, { headers: noStore });
}
