"use client";
import { useEffect, useState, type FormEvent } from "react";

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
    catch (failure) { setMessage(failure instanceof Error ? failure.message : "Speichern fehlgeschlagen."); } finally { setPending(false); }
  }
  return <form className="partner-form" onSubmit={save}><h3>Profil bearbeiten</h3><label>Name<input name="fullName" required minLength={2} maxLength={120} defaultValue={String(profile.full_name ?? "")} /></label><label>Kontosprache<select name="locale" defaultValue={String(profile.locale ?? "de")}><option value="de">Deutsch</option><option value="en">English</option><option value="fr">Français</option><option value="it">Italiano</option></select></label><p className="fine-print">Die Kontosprache wird gespeichert. Noch nicht alle Portaltexte sind übersetzt.</p><button className="button button-lime" disabled={pending}>Änderungen speichern</button>{message && <p role="status">{message}</p>}</form>;
}

export function ReviewApplication({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [pending, setPending] = useState(false); const [message, setMessage] = useState("");
  async function change(status: "reviewing" | "rejected" | "accepted") {
    setPending(true); setMessage("");
    try { await send("/api/partner-review", "PATCH", { id, status }); onSaved(); }
    catch (failure) { setMessage(failure instanceof Error ? failure.message : "Änderung fehlgeschlagen."); } finally { setPending(false); }
  }
  return <div style={{ display: "grid", gap: 8 }}><button className="button button-outline button-sm" disabled={pending} onClick={() => { if (window.confirm("Partner nach abgeschlossener Prüfung freigeben? Das Gym wird öffentlich und erhält Betreiberzugang. Konditionen und Verifikation müssen separat geklärt sein.")) void change("accepted"); }}>Freigeben</button><button className="button button-outline button-sm" disabled={pending} onClick={() => change("reviewing")}>In Prüfung</button><button className="button button-outline button-sm" disabled={pending} onClick={() => change("rejected")}>Ablehnen</button>{message && <span role="alert">{message}</span>}</div>;
}

export function TrainingActions({ onSaved }: { onSaved: () => void }) {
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
  async function checkin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    try { const data = await send("/api/checkins", "POST", { qrToken: token, idempotencyKey: key }); setMessage(`Check-in bei ${data.gym.name} erfasst. Der Reward ist bis zum Checkout vorgemerkt.`); setToken(""); setFromQr(false); setKey(crypto.randomUUID()); onSaved(); }
    catch (failure) { setMessage(failure instanceof Error ? failure.message : "Check-in fehlgeschlagen."); } finally { setPending(false); }
  }
  return <form className="partner-form" onSubmit={checkin} style={{ marginBottom: 24 }}><h3>Training starten</h3><label>Aktueller Zugangscode des Gyms<input value={token} onChange={event => { setToken(event.target.value); setKey(crypto.randomUUID()); }} required minLength={16} maxLength={512} autoComplete="off" /></label><p className="fine-print">{fromQr ? "Code vom QR-Scan übernommen. Tippe auf „Einchecken“, solange du im Gym bist." : "Scanne den QR-Code am Empfang mit der Kamera deines Handys – der Code wird dann automatisch eingesetzt."}</p><button className="button button-lime" disabled={pending}>{pending ? "Wird geprüft …" : "Einchecken"}</button>{message && <p role="status">{message}</p>}</form>;
}

export function CompleteTraining({ id, onSaved }: { id: string; onSaved: () => void }) {
  const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  async function complete() { setPending(true); try { const data = await send("/api/checkins/complete", "POST", { checkinId: id }); setMessage(data.reward_status === "available" ? "Reward freigegeben." : "Checkout erfasst. Reward-Status wird geprüft."); onSaved(); } catch (failure) { setMessage(failure instanceof Error ? failure.message : "Checkout fehlgeschlagen."); } finally { setPending(false); } }
  return <div><button className="button button-outline button-sm" disabled={pending} onClick={complete}>Training beenden</button>{message && <p role="status">{message}</p>}</div>;
}
