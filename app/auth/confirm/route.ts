import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/safe-redirect";

// E-mail links with a token hash (Supabase e-mail templates, see README "Passwort zurücksetzen").
// Unlike the code in /auth/callback, a token hash also works when the link opens in another browser than the request,
// e.g. a reset requested in the app and opened from the mail program.
const TYPES = new Set<EmailOtpType>(["recovery", "signup", "invite", "email", "email_change", "magiclink"]);

export async function GET(request: Request) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const fallback = type === "recovery" ? "/auth/passwort" : "/member";
  const next = safeRedirectPath(url.searchParams.get("next"), fallback);
  if (!tokenHash || !type || !TYPES.has(type)) return NextResponse.redirect(new URL("/login?error=callback", url.origin));
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(new URL(type === "recovery" ? "/login?mode=reset&error=callback" : "/login?error=callback", url.origin));
  return NextResponse.redirect(new URL(next, url.origin));
}
