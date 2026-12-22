import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The member's reward balance and what was deducted from invoices; wallet is null before migration 0029. */
export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Bitte melde dich an." }, { status: 401, headers: noStore });
    const { data, error } = await supabase.rpc("my_reward_wallet");
    if (error && ["42883", "PGRST202"].includes(error.code ?? "")) return NextResponse.json({ wallet: null }, { headers: noStore });
    if (error) return NextResponse.json({ error: "Dein Guthaben konnte nicht geladen werden." }, { status: 503, headers: noStore });
    return NextResponse.json({ wallet: data }, { headers: noStore });
  } catch { return NextResponse.json({ error: "Dein Guthaben konnte nicht geladen werden." }, { status: 503, headers: noStore }); }
}
