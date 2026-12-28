import { NextResponse } from "next/server";
import { waitlistSource } from "@/lib/schemas/waitlist";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/** Counts that the calculator was used, per day and origin. Nothing about the person or what they entered. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return new NextResponse(null, { status: 403 });
  const body = await request.json().catch(() => null) as { source?: unknown } | null;
  try { await createAdminSupabaseClient().rpc("count_calculator_use", { p_source: waitlistSource(body?.source) }); } catch { /* only a counter */ }
  return new NextResponse(null, { status: 204 });
}
