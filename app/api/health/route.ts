import { NextResponse } from "next/server";
import { isDemoMode } from "@/lib/demo/mode";
export const dynamic = "force-dynamic";
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let database = "not_configured";
  if (url && key) {
    try {
      const response = await fetch(`${url}/rest/v1/membership_plans?select=id&limit=0`, { headers: { apikey: key }, cache: "no-store", signal: AbortSignal.timeout(5000) });
      database = response.ok ? "reachable" : "unavailable";
    } catch { database = "unavailable"; }
  }
  return NextResponse.json({ status: database === "reachable" ? "ok" : "degraded", mode: isDemoMode ? "demo" : "production", database }, { status: database === "reachable" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
