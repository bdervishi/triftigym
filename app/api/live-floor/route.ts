import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const { data, error } = await supabase.from("gym_devices").select("id,gym_id,name,category,occupancy,confidence,occupied_since,last_observed_at,updated_at,gyms(name,city)").order("name");
    if (error) throw error;
    return NextResponse.json({ devices: data ?? [], source: "supabase" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("live floor query failed", error);
    return NextResponse.json({ error: "live_floor_unavailable" }, { status: 503 });
  }
}
