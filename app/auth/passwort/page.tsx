"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthLayout, MemberPass } from "@/components/auth/auth-layout";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

// Landing page of the password-reset e-mail: /auth/callback has already exchanged the link's code for a session.
export default function NewPasswordPage() {
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [account, setAccount] = useState("");
  useEffect(() => {
    let active = true;
    createBrowserSupabaseClient().auth.getUser()
      .then(({ data, error }) => { if (!active) return; setAccount(data.user?.email ?? ""); setState(!error && data.user ? "ready" : "invalid"); })
      .catch(() => { if (active) setState("invalid"); });
    return () => { active = false; };
  }, []);
  return <AuthLayout aside={<MemberPass />}>
    {state === "checking" && <p role="status" className="au-lead">Link wird geprüft …</p>}
    {state === "invalid" && <><h1>Link abgelaufen</h1><p className="au-lead" role="alert">Dieser Link ist ungültig oder abgelaufen. Jeder Link gilt nur einmal.</p><Link className="au-submit" href="/login?mode=reset">Neuen Link anfordern</Link></>}
    {state === "ready" && <><h1>Neues Passwort</h1><p className="au-lead">Danach meldest du dich damit auf der Website und in der App an.</p><NewPasswordForm account={account} /></>}
  </AuthLayout>;
}
