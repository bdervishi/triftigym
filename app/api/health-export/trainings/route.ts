import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { groupSets, HEALTH_EXPORT_MAX_PAGE_SIZE, HEALTH_EXPORT_PAGE_SIZE, nextSince, toHealthExportTraining, type HealthExportRow, type HealthExportSet, type HealthExportSetRow } from "@/lib/health-export";

// Data source for the Gymora app: the member's own completed trainings, only with export consent.
// GET /api/health-export/trainings?since=<ISO time, inclusive>&limit=<1..200>
// The app writes each training once into Apple Health or Health Connect and remembers its id.
// Each training carries its camera coach sets (phase 4); without migration 0023 the sets stay empty.
const querySchema = z.object({
  since: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(HEALTH_EXPORT_MAX_PAGE_SIZE).default(HEALTH_EXPORT_PAGE_SIZE),
});
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  const params = new URL(request.url).searchParams;
  const parsed = querySchema.safeParse({ since: params.get("since") ?? undefined, limit: params.get("limit") ?? undefined });
  if (!parsed.success) return NextResponse.json({ error: "invalid_query" }, { status: 400, headers: NO_STORE });
  const { since, limit } = parsed.data;
  const { data, error } = await supabase.rpc("health_export_trainings", { p_since: since ?? null, p_limit: limit });
  if (error) {
    if (MISSING.has(error.code ?? "")) return NextResponse.json({ error: "health_export_not_installed" }, { status: 503, headers: NO_STORE });
    if (error.message === "consent_required") return NextResponse.json({ error: "consent_required" }, { status: 403, headers: NO_STORE });
    if (error.message === "not_authenticated") return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
    console.error("health export trainings failed", error);
    return NextResponse.json({ error: "health_export_failed" }, { status: 500, headers: NO_STORE });
  }
  const rows = (data ?? []) as HealthExportRow[];
  let sets = new Map<string, HealthExportSet[]>();
  if (rows.length > 0) {
    const result = await supabase.rpc("health_export_training_sets", { p_checkin_ids: rows.map(row => row.id) });
    if (result.error && !MISSING.has(result.error.code ?? "")) {
      if (result.error.message === "consent_required") return NextResponse.json({ error: "consent_required" }, { status: 403, headers: NO_STORE });
      // Better no page than trainings without their sets: the app would never ask for them again.
      console.error("health export sets failed", result.error);
      return NextResponse.json({ error: "health_export_failed" }, { status: 500, headers: NO_STORE });
    }
    if (!result.error) sets = groupSets((result.data ?? []) as HealthExportSetRow[]);
  }
  const trainings = rows.map(row => toHealthExportTraining(row, sets.get(row.id) ?? []));
  return NextResponse.json({ format: 1, trainings, next_since: nextSince(trainings, limit) }, { headers: NO_STORE });
}
