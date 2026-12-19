import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { safeRedirectPath } from "@/lib/safe-redirect";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeRedirectPath(url.searchParams.get("next"));
  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // A reset link opened in another browser has no PKCE verifier: send the person back to request a new one.
    if (error) return NextResponse.redirect(new URL(next === "/auth/passwort" ? "/login?mode=reset&error=callback" : "/login?error=callback", url.origin));
  }
  return NextResponse.redirect(new URL(code ? next : "/login?error=callback", url.origin));
}
