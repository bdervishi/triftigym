"use client";

import { useState, type FormEvent } from "react";
import { SiteHeader } from "@/components/site-header";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { isDemoMode } from "@/lib/demo/mode";
import { safeRedirectPath } from "@/lib/safe-redirect";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get(isDemoMode ? "demo-password" : "password"));
    try {
      if (isDemoMode) {
        const response = await fetch("/api/demo-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, next: new URLSearchParams(window.location.search).get("next") }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.error || "Anmeldung fehlgeschlagen.");
        window.location.assign(data.next || "/member"); return;
      }
      const supabase = createBrowserSupabaseClient();
      if (mode === "register") {
        const next = safeRedirectPath(new URLSearchParams(window.location.search).get("next"), "");
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get("name")) }, emailRedirectTo: window.location.origin + "/auth/callback" + (next ? `?next=${encodeURIComponent(next)}` : "") } });
        if (error) throw new Error("Die Registrierung konnte nicht abgeschlossen werden. Bitte prüfe deine Angaben.");
        setMessage("Wenn die Registrierung möglich ist, erhältst du eine E-Mail zur Bestätigung. Prüfe auch deinen Spam-Ordner.");
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error || !data.user) throw new Error("Anmeldung fehlgeschlagen. Prüfe E-Mail und Passwort.");
        const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
        // Return to the requested page (e.g. a scanned check-in link), otherwise to the role's portal.
        const next = safeRedirectPath(new URLSearchParams(window.location.search).get("next"), "");
        // Members of an installer company land in the installer area (is_installer is false or missing otherwise).
        const installer = profile?.role === "member" && !next ? (await supabase.rpc("is_installer")).data === true : false;
        window.location.assign(next || (profile?.role === "platform_admin" ? "/admin" : ["gym_owner", "gym_manager"].includes(profile?.role ?? "") ? "/gym" : installer ? "/installateur" : "/member"));
      }
    } catch (failure) { setMessage(failure instanceof Error ? failure.message : "Die Anmeldung ist vorübergehend nicht verfügbar."); }
    finally { setPending(false); }
  }
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section partner-form-section" style={{ minHeight: "calc(100vh - 88px)" }}><div><p className="sport-kicker">GESCHÜTZTER ZUGANG.</p><h1 style={{ fontSize: "clamp(45px,6vw,80px)", letterSpacing: "-.065em", lineHeight: 1 }}>Schön, dass<br />du da bist.</h1><p>Mitglieder, Partner und Administratoren sehen jeweils nur ihren geschützten Bereich.</p>{isDemoMode && <div className="partner-steps"><h3>Entwicklungsvorschau</h3><p className="fine-print">Für die lokale Demo wird ein gemeinsames Demo-Passwort verwendet. Im Echtbetrieb übernimmt Supabase Auth die Benutzerkonten und Rollen.</p></div>}</div><form className="partner-form" style={{ alignSelf: "start" }} onSubmit={submit}><h2 style={{ margin: 0, fontSize: 30 }}>{isDemoMode ? "Demo anmelden" : mode === "login" ? "Anmelden" : "Konto erstellen"}</h2>{isDemoMode && <p className="form-message">Bitte Demo-Passwort eingeben. Es wird als HttpOnly-Session gespeichert.</p>}{!configured && !isDemoMode && <p className="form-message">Supabase ist noch nicht eingerichtet.</p>}{!isDemoMode && mode === "register" && <label>Dein Name<input name="name" required minLength={2} maxLength={120} autoComplete="name" /></label>}<label>{isDemoMode ? "Demo-Passwort" : "E-Mail"}<input name={isDemoMode ? "demo-password" : "email"} type={isDemoMode ? "password" : "email"} autoComplete={isDemoMode ? "current-password" : "email"} required maxLength={128} /></label>{!isDemoMode && <label>Passwort<input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 12 : 1} maxLength={128} /></label>}{!isDemoMode && mode === "register" && <p className="fine-print">Mindestens 12 Zeichen.</p>}{message && <p className="form-message" role="status">{message}</p>}<button className="button button-lime" disabled={pending || (!isDemoMode && !configured)}>{pending ? "Bitte warten …" : isDemoMode ? "Geschützt anmelden →" : mode === "login" ? "Anmelden →" : "Registrieren →"}</button>{!isDemoMode && <button type="button" className="text-action" onClick={() => { setMode(mode === "login" ? "register" : "login"); setMessage(""); }}>{mode === "login" ? "Noch kein Konto? Registrieren" : "Bereits registriert? Anmelden"}</button>}</form></main></div>;
}
