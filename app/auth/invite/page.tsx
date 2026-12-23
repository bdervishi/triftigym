"use client";
import { errorText } from "@/lib/error-text";
import { portalPathFor } from "@/lib/portal-path";
import { useEffect, useState } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export default function InvitePage() {
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("Einladung wird geprüft …");
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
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
        if (active) { setReady(true); setAccount(user.email ?? ""); setMessage("Lege dein persönliches Passwort fest."); }
      } catch { if (!active) return; setExpired(true); setMessage("Dieser Einladungslink ist abgelaufen oder wurde schon benutzt."); }
    }
    void accept();
    return () => { active = false; };
  }, []);
  return <main className="member-main"><h1>Zugang einrichten</h1><p role="status">{message}</p>{expired && <p>Dein Konto besteht bereits. <a className="text-action" href="/login?mode=reset">Neuen Link anfordern</a></p>}{ready && <form className="partner-form" onSubmit={async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("confirmation")) { setMessage("Die Passwörter stimmen nicht überein."); return; }
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error?.code === "weak_password") throw new Error("Dieses Passwort ist zu schwach. Wähle ein längeres oder weniger verbreitetes.");
      if (error || !data.user) throw new Error("Das Passwort konnte nicht gespeichert werden. Bitte versuche es erneut.");
      window.location.assign(await portalPathFor(supabase, data.user.id));
    } catch (failure) { setMessage(errorText(failure, "Das Passwort konnte nicht gespeichert werden.")); }
    finally { setBusy(false); }
  }}>{account && <p className="fine-print">Konto: <b>{account}</b></p>}<label>Neues Passwort<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label><label>Passwort wiederholen<input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={128} required /></label><button className="button button-lime" disabled={busy}>Passwort speichern</button></form>}</main>;
}
