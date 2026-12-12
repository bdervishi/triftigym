import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(92).default(7),
  gym: z.guid().optional(),
  device: z.guid().optional(),
});

/** Device utilisation (Auslastung) for admins and gym staff. Access is checked again inside device_usage_report. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = querySchema.safeParse(params);
  if (!parsed.success) return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { data, error } = await supabase.rpc("device_usage_report", {
      p_gym_id: parsed.data.gym ?? null,
      p_days: parsed.data.days,
      p_device_id: parsed.data.device ?? null,
    });
    if (error) {
      if (error.code === "42501") return NextResponse.json({ error: "forbidden" }, { status: 403 });
      if (error.code === "PGRST202" || error.code === "42883") return NextResponse.json({ error: "usage_not_installed" }, { status: 503 });
      throw error;
    }
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("device usage query failed", error);
    return NextResponse.json({ error: "usage_unavailable" }, { status: 503 });
  }
}
