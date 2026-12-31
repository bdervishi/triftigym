"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthLayout, MemberPass, StudioSteps } from "@/components/auth/auth-layout";
import { Alert } from "@/components/auth/alert";
import { Field, MailSent, PasswordField, ResendButton } from "@/components/auth/auth-fields";
import { authLink, type AuthPurpose } from "@/lib/auth-context";
import { errorText } from "@/lib/error-text";
import { shakeInvalid } from "@/lib/motion";
import { MINIMUM_AGE } from "@/lib/legal";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

const LEAD: Record<AuthPurpose, string> = {
  member: "Kostenlos und ohne Abo. Du brauchst nur eine E-Mail-Adresse.",
  studio: "Der erste Schritt für dein Studio. Verwende deine geschäftliche E-Mail-Adresse.",
  checkin: "Danach geht es mit deinem Check-in weiter.",
};

export function RegisterScreen({ next, purpose, configured, salesOpen }: { next: string; purpose: AuthPurpose; configured: boolean; salesOpen: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const studio = purpose === "studio";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError("");
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    try {
      const { error: failure } = await createBrowserSupabaseClient().auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim(), ...(next ? { signup_next: next } : {}) }, emailRedirectTo: window.location.origin + "/auth/callback" + (next ? `?next=${encodeURIComponent(next)}` : "") } });
      if (failure?.name === "AuthRetryableFetchError") throw failure;
      if (failure?.code === "weak_password") throw new Error("Dieses Passwort ist zu schwach. Wähle ein längeres oder weniger verbreitetes.");
      if (failure?.status === 429) throw new Error("Gerade gibt es zu viele Registrierungen. Bitte versuche es in ein paar Minuten erneut.");
      if (failure) throw new Error("Die Registrierung konnte nicht abgeschlossen werden. Bitte prüfe deine Angaben.");
      setSent(true);
    } catch (failure) { setError(errorText(failure, "Die Registrierung ist vorübergehend nicht verfügbar.")); }
    finally { setPending(false); }
  }

  return <AuthLayout aside={studio ? <StudioSteps /> : <MemberPass name={name} />}>
    {/* Supabase does not say when the address already has an account, so the text covers both cases. */}
    {sent ? <MailSent email={email.trim()}><p>Bestätige deine Adresse über den Link in der E-Mail, dann ist dein Konto bereit.</p><p>Nichts angekommen? Schau im Spam-Ordner nach. Vielleicht hast du auch schon ein Konto: Dann <Link href={authLink("/login", next)}>melde dich an</Link> oder <Link href="/login?mode=reset">setze dein Passwort zurück</Link>.</p><div className="au-links"><ResendButton email={email.trim()} wait /><button type="button" className="au-link" onClick={() => setSent(false)}>Andere Adresse verwenden</button></div></MailSent> : <>
      <h1>{studio ? "Konto für dein Studio" : "Konto erstellen"}</h1>
      <p className="au-lead">{LEAD[purpose]}</p>
      <form className="au-form" onSubmit={submit} onInvalidCapture={shakeInvalid}>
        {!configured && <Alert>Die Registrierung ist hier noch nicht eingerichtet.</Alert>}
        {!studio && !salesOpen && <p className="au-note">Abos sind noch nicht buchbar, weil noch kein Studio dabei ist. <Link href="/warteliste?von=registrierung">Auf der Warteliste</Link> erfährst du, wann es losgeht.</p>}
        {error && <Alert>{error}</Alert>}
        <Field label={studio ? "Dein Vor- und Nachname" : "Vor- und Nachname"} name="name" autoComplete="name" autoCapitalize="words" required minLength={2} maxLength={120} value={name} onChange={event => setName(event.target.value)} />
        <Field label="E-Mail-Adresse" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} />
        <PasswordField fresh />
        <button className="au-submit" disabled={pending || !configured}>{pending ? "Einen Moment …" : "Konto erstellen"}</button>
        <p className="au-hint">{!studio && `Mitglied werden kannst du ab ${MINIMUM_AGE} Jahren, unter 18 mit Zustimmung deiner Eltern. `}Wie wir deine Daten bearbeiten, steht im <Link href="/privacy" target="_blank">Datenschutzhinweis</Link>.</p>
      </form>
      <div className="au-other"><p>Schon ein Konto?</p><Link className="au-secondary" href={authLink("/login", next)}>Anmelden</Link></div>
    </>}
  </AuthLayout>;
}
