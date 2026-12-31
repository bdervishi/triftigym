"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/auth/alert";
import { Field, MailSent, PasswordField, ResendButton } from "@/components/auth/auth-fields";
import { authLink, type AuthPurpose } from "@/lib/auth-context";
import { isDemoMode } from "@/lib/demo/mode";
import { errorText } from "@/lib/error-text";
import { shakeInvalid } from "@/lib/motion";
import { portalPathFor } from "@/lib/portal-path";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const LEAD: Record<AuthPurpose, string> = {
  member: "Melde dich mit deiner E-Mail-Adresse an.",
  studio: "Danach geht es mit der Anmeldung deines Studios weiter.",
  checkin: "Danach geht dein Check-in direkt weiter.",
};

export function LoginForm({ next, purpose, reset, linkFailed, configured }: { next: string; purpose: AuthPurpose; reset: boolean; linkFailed: boolean; configured: boolean }) {
  const [mode, setMode] = useState<"login" | "reset">(reset ? "reset" : "login");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState("");
  const [error, setError] = useState(!linkFailed ? "" : reset
    ? "Dieser Link ist ungültig, abgelaufen oder wurde in einem anderen Browser geöffnet. Fordere hier einen neuen an und öffne ihn im selben Browser."
    : "Dieser Link ist abgelaufen oder wurde schon benutzt. Melde dich einfach an: Oft ist deine E-Mail-Adresse bereits bestätigt.");
  const change = (to: "login" | "reset") => { setMode(to); setError(""); setUnconfirmed(""); setSent(false); };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setUnconfirmed("");
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    const address = email.trim();
    let leaving = false;
    try {
      if (isDemoMode) {
        const response = await fetch("/api/demo-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, next: next || null }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.error || "Anmeldung fehlgeschlagen.");
        leaving = true; window.location.assign(data.next || "/member"); return;
      }
      const supabase = createBrowserSupabaseClient();
      if (mode === "reset") {
        const { error: failure } = await supabase.auth.resetPasswordForEmail(address, { redirectTo: window.location.origin + "/auth/callback?next=" + encodeURIComponent("/auth/passwort") });
        if (failure?.name === "AuthRetryableFetchError") throw failure;
        if (failure?.status === 429) throw new Error("Bitte warte eine Minute, bevor du einen neuen Link anforderst.");
        if (failure) throw new Error("Der Link konnte nicht verschickt werden. Bitte versuche es später erneut.");
        setSent(true); return;
      }
      const { data, error: failure } = await supabase.auth.signInWithPassword({ email: address, password });
      if (failure?.name === "AuthRetryableFetchError") throw failure;
      if (failure?.code === "email_not_confirmed" || failure?.message === "Email not confirmed") { setUnconfirmed(address); throw new Error("Deine E-Mail-Adresse ist noch nicht bestätigt. Öffne den Link in der E-Mail von Gymora."); }
      if (failure?.status === 429) throw new Error("Zu viele Versuche. Bitte warte ein paar Minuten.");
      if (failure || !data.user) throw new Error("E-Mail oder Passwort stimmt nicht.");
      // Return to the requested page (e.g. a scanned check-in link), otherwise to the role's portal.
      const target = next || await portalPathFor(supabase, data.user.id);
      leaving = true; window.location.assign(target);
    } catch (failure) { setError(errorText(failure, "Die Anmeldung ist vorübergehend nicht verfügbar.")); }
    finally { if (!leaving) setPending(false); }
  }

  // Same answer whether or not the address has an account, so the form does not reveal who is registered.
  if (sent) return <MailSent email={email.trim()}><p>Besteht ein Konto mit dieser Adresse, findest du dort einen Link für ein neues Passwort. Öffne ihn in diesem Browser. Schau auch im Spam-Ordner nach.</p><div className="au-links"><button type="button" className="au-link" onClick={() => setSent(false)}>Andere Adresse verwenden</button><button type="button" className="au-link" onClick={() => change("login")}>Zurück zur Anmeldung</button></div></MailSent>;
  return <>
    <h1>{mode === "reset" ? "Passwort vergessen?" : "Willkommen zurück"}</h1>
    <p className="au-lead">{isDemoMode ? "Lokale Vorschau: Gib das gemeinsame Demo-Passwort ein." : mode === "reset" ? "Wir schicken dir einen Link, mit dem du ein neues festlegst." : LEAD[purpose]}</p>
    <form className="au-form" onSubmit={submit} onInvalidCapture={shakeInvalid}>
      {!configured && !isDemoMode && <Alert>Die Anmeldung ist hier noch nicht eingerichtet.</Alert>}
      {error && <Alert>{error}{unconfirmed && <div className="au-links"><ResendButton email={unconfirmed} /></div>}</Alert>}
      {!isDemoMode && <Field key="email" label="E-Mail-Adresse" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} />}
      {mode === "login" && <PasswordField label={isDemoMode ? "Demo-Passwort" : "Passwort"} />}
      {mode === "login" && !isDemoMode && <button type="button" className="au-link au-forgot" onClick={() => change("reset")}>Passwort vergessen?</button>}
      <button className="au-submit" disabled={pending || (!isDemoMode && !configured)}>{pending ? "Einen Moment …" : mode === "reset" ? "Link senden" : "Anmelden"}</button>
    </form>
    {!isDemoMode && (mode === "reset" ? <button type="button" className="au-link au-back" onClick={() => change("login")}><ArrowLeft size={16} aria-hidden="true" /> Zurück zur Anmeldung</button>
      : <div className="au-other"><p>Noch kein Konto?</p><Link className="au-secondary" href={authLink("/registrieren", next)}>Konto erstellen</Link></div>)}
  </>;
}
