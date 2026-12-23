"use client";

import { errorText } from "@/lib/error-text";
import { useEffect, useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { portalPathFor } from "@/lib/portal-path";

// Landing page of the password-reset e-mail: /auth/callback has already exchanged the link's code for a session.
export default function NewPasswordPage() {
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    createBrowserSupabaseClient().auth.getUser()
      .then(({ data, error }) => { if (active) setState(!error && data.user ? "ready" : "invalid"); })
      .catch(() => { if (active) setState("invalid"); });
    return () => { active = false; };
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("confirmation")) { setMessage("Die Passwörter stimmen nicht überein."); return; }
    setBusy(true); setMessage("");
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error?.code === "same_password") throw new Error("Bitte wähle ein anderes Passwort als bisher.");
      if (error?.code === "weak_password") throw new Error("Dieses Passwort ist zu schwach. Wähle ein längeres oder weniger verbreitetes.");
      if (error || !data.user) throw new Error("Das Passwort konnte nicht gespeichert werden. Bitte versuche es erneut.");
      setMessage("Passwort gespeichert. Du wirst weitergeleitet …");
      window.location.assign(await portalPathFor(supabase, data.user.id));
    } catch (failure) { setMessage(errorText(failure, "Das Passwort konnte nicht gespeichert werden.")); setBusy(false); }
  }
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section partner-form-section" style={{ minHeight: "calc(100vh - 88px)" }}>
    <div><p className="sport-kicker">KONTO.</p><h1 style={{ fontSize: "clamp(45px,6vw,80px)", letterSpacing: "-.065em", lineHeight: 1 }}>Neues<br />Passwort.</h1><p>Lege ein neues Passwort fest. Danach meldest du dich damit auf der Website und in der App an.</p></div>
    {state === "checking" && <p role="status">Link wird geprüft …</p>}
    {state === "invalid" && <div className="partner-form" style={{ alignSelf: "start" }}><h2 style={{ margin: 0, fontSize: 30 }}>Link abgelaufen</h2><p className="form-message" role="alert">Dieser Link ist ungültig oder abgelaufen. Fordere einen neuen an; jeder Link gilt nur einmal.</p><a className="button button-lime" href="/login?mode=reset">Neuen Link anfordern →</a></div>}
    {state === "ready" && <form className="partner-form" style={{ alignSelf: "start" }} onSubmit={submit}>
      <h2 style={{ margin: 0, fontSize: 30 }}>Passwort festlegen</h2>
      <label>Neues Passwort<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <label>Passwort wiederholen<input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <p className="fine-print">Mindestens 12 Zeichen.</p>
      {message && <p className="form-message" role="status">{message}</p>}
      <button className="button button-lime" disabled={busy}>{busy ? "Bitte warten …" : "Passwort speichern →"}</button>
    </form>}
  </main></div>;
}
