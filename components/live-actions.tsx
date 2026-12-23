"use client";
import { errorText } from "@/lib/error-text";
import { useEffect, useState, type FormEvent } from "react";
import { checkoutResultMessage } from "@/lib/domain/checkin-messages";
import { TRAINING_FINISHED_EVENT } from "@/lib/native/run-health-sync";

async function send(url: string, method: string, body: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Vorgang fehlgeschlagen.");
  return data;
}

export function ProfileForm({ profile, onSaved }: { profile: Record<string, unknown>; onSaved: () => void }) {
  const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setPending(true);
    try { await send("/api/profile", "PATCH", { fullName: form.get("fullName"), locale: form.get("locale") }); setMessage("Profil gespeichert."); onSaved(); }
    catch (failure) { setMessage(errorText(failure, "Speichern fehlgeschlagen.")); } finally { setPending(false); }
  }
  return <form className="partner-form" onSubmit={save}><label>Name<input name="fullName" required minLength={2} maxLength={120} defaultValue={String(profile.full_name ?? "")} /></label><label>Kontosprache<select name="locale" defaultValue={String(profile.locale ?? "de")}><option value="de">Deutsch</option><option value="en">English</option><option value="fr">Français</option><option value="it">Italiano</option></select></label><p className="fine-print">Gymora ist vorerst nur auf Deutsch verfügbar. Deine Wahl wird gespeichert und gilt, sobald weitere Sprachen dazukommen.</p><button className="button button-lime" disabled={pending}>Änderungen speichern</button>{message && <p role="status">{message}</p>}</form>;
}

/** Closes a review case; the reward itself is not touched. */
export function CloseReviewCase({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [pending, setPending] = useState(false); const [message, setMessage] = useState("");
  async function close() {
    setPending(true); setMessage("");
    try { await send("/api/admin/review-cases", "PATCH", { id }); onSaved(); }
    catch (failure) { setMessage(errorText(failure, "Der Fall konnte nicht geschlossen werden.")); setPending(false); }
  }
  return <div className="ui-actions"><button className="ui-btn ui-btn-primary" disabled={pending} onClick={() => void close()}>Als erledigt markieren</button>{message && <span role="alert" className="ui-error-text">{message}</span>}</div>;
}

export function ReviewApplication({ id, status = "new", onSaved }: { id: string; status?: string; onSaved: () => void }) {
  const [pending, setPending] = useState(false); const [message, setMessage] = useState("");
  async function change(status: "reviewing" | "rejected" | "accepted") {
    setPending(true); setMessage("");
    try { await send("/api/partner-review", "PATCH", { id, status }); onSaved(); }
    catch (failure) { setMessage(errorText(failure, "Änderung fehlgeschlagen.")); } finally { setPending(false); }
  }
  if (status === "rejected") return <div className="ui-actions"><span className="ui-muted">Abgelehnt.</span><button className="ui-btn ui-btn-ghost" disabled={pending} onClick={() => change("reviewing")}>Wieder in Prüfung nehmen</button>{message && <span role="alert" className="ui-error-text">{message}</span>}</div>;
  return <div className="ui-actions"><button className="ui-btn ui-btn-primary" disabled={pending} onClick={() => { if (window.confirm("Partner nach abgeschlossener Prüfung freigeben? Das Gym wird öffentlich und erhält Betreiberzugang. Konditionen und Verifikation müssen separat geklärt sein.")) void change("accepted"); }}>Freigeben</button><button className="ui-btn ui-btn-ghost" disabled={pending} onClick={() => change("reviewing")}>In Prüfung nehmen</button><button className="ui-btn ui-btn-danger" disabled={pending} onClick={() => { if (window.confirm("Bewerbung ablehnen? Das Studio sieht den Status «Abgelehnt», bekommt aber keine E-Mail.")) void change("rejected"); }}>Ablehnen</button>{message && <span role="alert" className="ui-error-text">{message}</span>}</div>;
}

/** Check-in and checkout with the gym's QR code. With a running session the same scan ends it. */
export function TrainingActions({ openCheckinId, loading = false, onSaved }: { openCheckinId?: string; loading?: boolean; onSaved: () => void }) {
  const [token, setToken] = useState(""); const [pending, setPending] = useState(false); const [message, setMessage] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [fromQr, setFromQr] = useState(false);
  useEffect(() => {
    // A scanned gym QR code opens /member/activity?code=…: take the code and drop it from the address bar.
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (!code) return;
    params.delete("code");
    window.history.replaceState(null, "", window.location.pathname + (params.toString() ? `?${params}` : ""));
    if (code.length >= 16 && code.length <= 512) { setToken(code); setKey(crypto.randomUUID()); setFromQr(true); }
  }, []);
  useEffect(() => {
    // The review card (review accounts only) hands over the current test-gym code.
    const use = (event: Event) => { const code = (event as CustomEvent<string>).detail; if (typeof code === "string") { setToken(code); setKey(crypto.randomUUID()); setFromQr(false); } };
    window.addEventListener("gymora:use-checkin-code", use);
    return () => window.removeEventListener("gymora:use-checkin-code", use);
  }, []);
  const checkout = Boolean(openCheckinId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    try {
      if (openCheckinId) { setMessage(checkoutResultMessage(await send("/api/checkins/complete", "POST", { checkinId: openCheckinId, qrToken: token }))); window.dispatchEvent(new Event(TRAINING_FINISHED_EVENT)); }
      else { const data = await send("/api/checkins", "POST", { qrToken: token, idempotencyKey: key }); setMessage(`Check-in bei ${data.gym.name} erfasst. Scanne beim Gehen den QR-Code erneut, um dein Training zu beenden.`); }
      setToken(""); setFromQr(false); setKey(crypto.randomUUID()); onSaved();
    } catch (failure) { setMessage(errorText(failure, checkout ? "Checkout fehlgeschlagen." : "Check-in fehlgeschlagen.")); }
    finally { setPending(false); }
  }
  return <form className="partner-form" onSubmit={submit} style={{ marginBottom: 24 }}>
    <h3>{checkout ? "Training beenden" : "Training starten"}</h3>
    <label>Code des Gyms<input value={token} onChange={event => { setToken(event.target.value); setKey(crypto.randomUUID()); setFromQr(false); }} required minLength={8} maxLength={512} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="z. B. K7P4-QX9M" /></label>
    <p className="fine-print">{fromQr ? (checkout ? "Code vom QR-Scan übernommen. Tippe auf „Auschecken“, um dein Training zu beenden." : "Code vom QR-Scan übernommen. Tippe auf „Einchecken“, solange du im Gym bist.") : checkout ? "Tippe beim Gehen den aktuellen Code vom Empfang ein oder scanne den QR-Code. Ohne Code gibt es keinen Reward; nach 5 Stunden endet ein offenes Training automatisch." : "Tippe den 8-stelligen Code unter dem QR-Code am Empfang ein, oder scanne den QR-Code mit der Handykamera, dann wird er automatisch eingesetzt."}</p>
    <button className="button button-lime" disabled={pending || loading}>{pending ? "Wird geprüft …" : loading ? "Trainings werden geladen …" : checkout ? "Auschecken" : "Einchecken"}</button>
    {message && <p role="status">{message}</p>}
  </form>;
}
