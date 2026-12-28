"use client";
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff, MailCheck, TriangleAlert } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { errorText } from "@/lib/error-text";

export const PASSWORD_LENGTH = 12;

export function Field({ label, aside, hint, ...input }: { label: string; aside?: ReactNode; hint?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="au-field"><div className="au-label"><label htmlFor={id}>{label}</label>{aside}</div><input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />{hint && <p id={`${id}-hint`} className="au-hint">{hint}</p>}</div>;
}

/** Password with a button to show it. For a new one, twelve marks fill up until it is long enough. */
export function PasswordField({ label = "Passwort", name = "password", fresh = false, meter = fresh, aside }: { label?: string; name?: string; fresh?: boolean; meter?: boolean; aside?: ReactNode }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const [length, setLength] = useState(0);
  const missing = PASSWORD_LENGTH - length;
  return <div className="au-field">
    <div className="au-label"><label htmlFor={id}>{label}</label>{aside}</div>
    <div className="au-password">
      <input id={id} name={name} type={shown ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={fresh ? PASSWORD_LENGTH : 1} maxLength={128} aria-describedby={meter ? `${id}-hint` : undefined} onChange={event => setLength(event.target.value.length)} />
      <button type="button" aria-label={shown ? "Passwort verbergen" : "Passwort anzeigen"} aria-pressed={shown} onClick={() => setShown(value => !value)}>{shown ? <EyeOff size={20} /> : <Eye size={20} />}</button>
    </div>
    {meter && <><div className="au-meter" aria-hidden="true">{Array.from({ length: PASSWORD_LENGTH }, (_, index) => <i key={index} className={index < length ? "is-on" : ""} />)}</div>
      <p id={`${id}-hint`} className="au-hint">{length === 0 ? `Mindestens ${PASSWORD_LENGTH} Zeichen. Ein kurzer Satz ist leicht zu merken.` : missing > 0 ? `Noch ${missing} Zeichen` : "Lang genug"}</p></>}
  </div>;
}

export function Alert({ children }: { children: ReactNode }) {
  return <div className="au-alert" role="alert"><TriangleAlert size={19} aria-hidden="true" /><div>{children}</div></div>;
}

/** Sends the confirmation mail again. Supabase allows one a minute, so the button counts down after each mail. */
export function ResendButton({ email, wait = false }: { email: string; wait?: boolean }) {
  const [left, setLeft] = useState(wait ? 60 : 0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { if (left <= 0) return; const timer = window.setTimeout(() => setLeft(left - 1), 1000); return () => window.clearTimeout(timer); }, [left]);
  async function resend() {
    setBusy(true); setNote("");
    try {
      const { error } = await createBrowserSupabaseClient().auth.resend({ type: "signup", email });
      if (error?.status === 429) { setLeft(60); throw new Error("Bitte warte eine Minute, bevor du die E-Mail erneut anforderst."); }
      if (error) throw error.name === "AuthRetryableFetchError" ? error : new Error("Die E-Mail konnte nicht verschickt werden. Bitte versuche es später erneut.");
      setNote("Die E-Mail ist unterwegs."); setLeft(60);
    } catch (failure) { setNote(errorText(failure, "Die E-Mail konnte nicht verschickt werden.")); }
    finally { setBusy(false); }
  }
  return <><button type="button" className="au-link" disabled={busy || left > 0} onClick={() => void resend()}>{busy ? "Wird gesendet …" : left > 0 ? `E-Mail erneut senden in ${left} s` : "E-Mail erneut senden"}</button>{note && <p className="au-hint" role="status">{note}</p>}</>;
}

/** Replaces the form once a mail is on its way. */
export function MailSent({ email, title = "Schau in dein Postfach", children }: { email: string; title?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  return <div className="au-sent" ref={box} tabIndex={-1} role="status"><span aria-hidden="true"><MailCheck size={26} /></span><h1>{title}</h1><p className="au-lead">Gesendet an <b>{email}</b></p>{children}</div>;
}
