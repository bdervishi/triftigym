import { NextResponse } from "next/server";
import { checkoutRequestSchema } from "@/lib/schemas/checkins";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = checkoutRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please provide a valid check-in." }, { status: 400 });
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Please sign in to check out." }, { status: 401 });
    const { data, error } = await supabase.rpc("complete_checkin", { p_checkin_id: parsed.data.checkinId });
    if (error) { console.error("checkout.process_failed", { code: error.code }); return NextResponse.json({ error: "We couldn’t complete this visit. Please try again." }, { status: 422 }); }
    return NextResponse.json(data);
  } catch (error) { console.error("checkout.unexpected_error", { message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 }); }
}
