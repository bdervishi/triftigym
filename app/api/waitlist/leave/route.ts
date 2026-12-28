import { NextResponse } from "next/server";
import { waitlistTokenSchema } from "@/lib/schemas/waitlist";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/** Deletes the entry. An entry that is already gone is fine too. */
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Ungültiger Ursprung." }, { status: 403 });
  const parsed = waitlistTokenSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Dieser Link ist nicht vollständig. Öffne ihn bitte direkt aus der E-Mail." }, { status: 400 });
  try {
    const { error } = await createAdminSupabaseClient().rpc("leave_waitlist", { p_token: parsed.data.token });
    if (error) throw new Error(error.code);
    return NextResponse.json({ ok: true });
  } catch (failure) {
    console.error("waitlist.leave_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return NextResponse.json({ error: "Das hat gerade nicht geklappt. Bitte versuche es noch einmal." }, { status: 503 });
  }
}
