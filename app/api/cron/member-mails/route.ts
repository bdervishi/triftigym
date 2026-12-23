import { NextResponse } from "next/server";
import { refuseCron } from "@/lib/cron-auth";
import { expireRewardBalances, sendOpenMemberMails } from "@/lib/member-mails";
import { sendOpenPartnerMails } from "@/lib/partner-mails";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

// Sends mails to members and about studio applications that could not be sent at once, and lets reward balances lapse 12 months after
// the last subscription ended. Called every 5 minutes by the database timer (migration 0036), and as a fallback by
// .github/workflows/camera-health.yml with "Authorization: Bearer $CRON_SECRET".
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const refused = await refuseCron(request, "member-mails", createAdminSupabaseClient);
  if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status, headers: noStore });
  const db = createAdminSupabaseClient();
  const [mails, partner] = await Promise.all([sendOpenMemberMails(db, 20), sendOpenPartnerMails(db, 20)]);
  return NextResponse.json({ ...mails, partner, expired: await expireRewardBalances(db) }, { headers: noStore });
}
