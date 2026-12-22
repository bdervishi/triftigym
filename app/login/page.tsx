"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { MINIMUM_AGE } from "@/lib/legal";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { isDemoMode } from "@/lib/demo/mode";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { portalPathFor } from "@/lib/portal-path";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register" | "reset">("login");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  useEffect(() => {
    // Read on the client only: /login?mode=reset opens the reset form, ?error=callback comes from an expired or used e-mail link.
    const params = new URLSearchParams(window.location.search);
    const reset = params.get("mode") === "reset";
    if (reset) setMode("reset");
    if (params.get("error") === "callback") setMessage(reset
      ? "Dieser Link ist ungültig, abgelaufen oder wurde in einem anderen Browser geöffnet. Fordere hier einen neuen an und öffne ihn im selben Browser."
      : "Dieser Link ist ungültig oder abgelaufen. Fordere bei Bedarf einen neuen an.");
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get(isDemoMode ? "demo-password" : "password") ?? "");
    try {
      if (isDemoMode) {
        const response = await fetch("/api/demo-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, next: new URLSearchParams(window.location.search).get("next") }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.error || "Anmeldung fehlgeschlagen.");
        window.location.assign(data.next || "/member"); return;
      }
      const supabase = createBrowserSupabaseClient();
      if (mode === "reset") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin + "/auth/callback?next=" + encodeURIComponent("/auth/passwort") });
        // Same answer whether or not the address has an account, so the form does not reveal who is registered.
        if (error && error.status !== 429) throw new Error("Der Link konnte nicht verschickt werden. Bitte versuche es später erneut.");
        if (error) throw new Error("Bitte warte eine Minute, bevor du einen neuen Link anforderst.");
        setMessage("Wenn ein Konto mit dieser Adresse besteht, erhältst du eine E-Mail mit einem Link zum Zurücksetzen. Prüfe auch deinen Spam-Ordner.");
      } else if (mode === "register") {
        const next = safeRedirectPath(new URLSearchParams(window.location.search).get("next"), "");
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get("name")) }, emailRedirectTo: window.location.origin + "/auth/callback" + (next ? `?next=${encodeURIComponent(next)}` : "") } });
        if (error) throw new Error("Die Registrierung konnte nicht abgeschlossen werden. Bitte prüfe deine Angaben.");
        setMessage("Wenn die Registrierung möglich ist, erhältst du eine E-Mail zur Bestätigung. Prüfe auch deinen Spam-Ordner.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error || !data.user) throw new Error("Anmeldung fehlgeschlagen. Prüfe E-Mail und Passwort.");
        // Return to the requested page (e.g. a scanned check-in link), otherwise to the role's portal.
        const next = safeRedirectPath(new URLSearchParams(window.location.search).get("next"), "");
        window.location.assign(next || await portalPathFor(supabase, data.user.id));
      }
    } catch (failure) { setMessage(failure instanceof Error ? failure.message : "Die Anmeldung ist vorübergehend nicht verfügbar."); }
    finally { setPending(false); }
  }
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section partner-form-section" style={{ minHeight: "calc(100vh - 88px)" }}><div><p className="sport-kicker">GESCHÜTZTER ZUGANG.</p><h1 style={{ fontSize: "clamp(45px,6vw,80px)", letterSpacing: "-.065em", lineHeight: 1 }}>Schön, dass<br />du da bist.</h1><p>Mitglieder, Partner und Administratoren sehen jeweils nur ihren geschützten Bereich.</p>{isDemoMode && <div className="partner-steps"><h3>Entwicklungsvorschau</h3><p className="fine-print">Für die lokale Demo wird ein gemeinsames Demo-Passwort verwendet. Im Echtbetrieb übernimmt Supabase Auth die Benutzerkonten und Rollen.</p></div>}</div><form className="partner-form" style={{ alignSelf: "start" }} onSubmit={submit}><h2 style={{ margin: 0, fontSize: 30 }}>{isDemoMode ? "Demo anmelden" : mode === "login" ? "Anmelden" : mode === "reset" ? "Passwort zurücksetzen" : "Konto erstellen"}</h2>{isDemoMode && <p className="form-message">Bitte Demo-Passwort eingeben. Es wird als HttpOnly-Session gespeichert.</p>}{!configured && !isDemoMode && <p className="form-message">Supabase ist noch nicht eingerichtet.</p>}{!isDemoMode && mode === "register" && <label>Dein Name<input name="name" required minLength={2} maxLength={120} autoComplete="name" /></label>}<label>{isDemoMode ? "Demo-Passwort" : "E-Mail"}<input name={isDemoMode ? "demo-password" : "email"} type={isDemoMode ? "password" : "email"} autoComplete={isDemoMode ? "current-password" : "email"} required maxLength={128} /></label>{!isDemoMode && mode === "reset" && <p className="fine-print">Gib die E-Mail-Adresse deines Kontos ein. Wir schicken dir einen Link, mit dem du ein neues Passwort festlegst.</p>}{!isDemoMode && mode !== "reset" && <label>Passwort<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 12 : 1} maxLength={128} /></label>}{!isDemoMode && mode === "register" && <p className="fine-print">Mindestens 12 Zeichen. Mitglied werden kannst du ab {MINIMUM_AGE} Jahren; unter 18 brauchst du die Zustimmung deiner Eltern. Wie wir deine Daten bearbeiten, steht im <a href="/privacy" target="_blank" rel="noopener">Datenschutzhinweis</a>.</p>}{message && <p className="form-message" role="status">{message}</p>}<button className="button button-lime" disabled={pending || (!isDemoMode && !configured)}>{pending ? "Bitte warten …" : isDemoMode ? "Geschützt anmelden →" : mode === "login" ? "Anmelden →" : mode === "reset" ? "Link senden →" : "Registrieren →"}</button>{!isDemoMode && mode === "login" && <button type="button" className="text-action" onClick={() => { setMode("reset"); setMessage(""); }}>Passwort vergessen?</button>}{!isDemoMode && <button type="button" className="text-action" onClick={() => { setMode(mode === "login" ? "register" : "login"); setMessage(""); }}>{mode === "login" ? "Noch kein Konto? Registrieren" : "Bereits registriert? Anmelden"}</button>}<p className="fine-print"><a href="/agb">AGB</a> · <a href="/privacy">Datenschutz</a> · <a href="/impressum">Impressum</a></p></form></main></div>;
}
