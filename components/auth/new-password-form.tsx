"use client";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/auth/alert";
import { PasswordField } from "@/components/auth/auth-fields";
import { errorText } from "@/lib/error-text";
import { portalPathFor } from "@/lib/portal-path";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

/** Sets a password for the person who is signed in through the link, then opens their area. */
export function NewPasswordForm({ account }: { account?: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password !== form.get("confirmation")) { setError("Die Passwörter stimmen nicht überein."); return; }
    setBusy(true); setError("");
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: failure } = await supabase.auth.updateUser({ password });
      if (failure?.name === "AuthRetryableFetchError") throw failure;
      if (failure?.code === "same_password") throw new Error("Bitte wähle ein anderes Passwort als bisher.");
      if (failure?.code === "weak_password") throw new Error("Dieses Passwort ist zu schwach. Wähle ein längeres oder weniger verbreitetes.");
      if (failure || !data.user) throw new Error("Das Passwort konnte nicht gespeichert werden. Bitte versuche es erneut.");
      window.location.assign(await portalPathFor(supabase, data.user.id));
    } catch (failure) { setError(errorText(failure, "Das Passwort konnte nicht gespeichert werden.")); setBusy(false); }
  }
  return <form className="au-form" onSubmit={submit}>
    {error && <Alert>{error}</Alert>}
    {/* Tells password managers which account the new password belongs to. */}
    {account && <p className="au-note">Konto: <b>{account}</b><input type="hidden" name="username" autoComplete="username" value={account} readOnly /></p>}
    <PasswordField label="Neues Passwort" fresh />
    <PasswordField label="Passwort wiederholen" name="confirmation" fresh meter={false} />
    <button className="au-submit" disabled={busy}>{busy ? "Einen Moment …" : "Passwort speichern"}</button>
  </form>;
}
