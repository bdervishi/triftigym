"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthLayout, MemberPass } from "@/components/auth/auth-layout";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export default function InvitePage() {
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [account, setAccount] = useState("");
  useEffect(() => {
    let active = true;
    async function accept() {
      try {
        const db = createBrowserSupabaseClient();
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const access = hash.get("access_token");
        const refresh = hash.get("refresh_token");
        const code = new URLSearchParams(window.location.search).get("code");
        // A failed link must not offer to change the password of whoever is signed in here.
        if (hash.has("error")) throw new Error("invalid_invitation");
        if (access && refresh) {
          window.history.replaceState(null, "", "/auth/invite");
          const { error } = await db.auth.setSession({ access_token: access, refresh_token: refresh });
          if (error) throw error;
        } else if (code) {
          const { error } = await db.auth.exchangeCodeForSession(code);
          window.history.replaceState(null, "", "/auth/invite");
          if (error) throw error;
        }
        const { data: { user }, error } = await db.auth.getUser();
        if (error || !user) throw new Error("invalid_invitation");
        if (active) { setAccount(user.email ?? ""); setState("ready"); }
      } catch { if (active) setState("invalid"); }
    }
    void accept();
    return () => { active = false; };
  }, []);
  return <AuthLayout aside={<MemberPass />}>
    <h1>{state === "invalid" ? "Einladung abgelaufen" : "Zugang einrichten"}</h1>
    <p className="au-lead" role="status">{state === "invalid" ? "Dieser Einladungslink ist abgelaufen oder wurde schon benutzt. Dein Konto besteht bereits." : state === "ready" ? "Lege dein persönliches Passwort fest." : "Einladung wird geprüft …"}</p>
    {state === "invalid" && <Link className="au-submit" href="/login?mode=reset">Neuen Link anfordern</Link>}
    {state === "ready" && <NewPasswordForm account={account} />}
  </AuthLayout>;
}
