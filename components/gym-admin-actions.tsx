"use client";

import { errorText } from "@/lib/error-text";
import { useState } from "react";

type Action = "approve" | "reject" | "suspend" | "reactivate" | "review";
const needsReason = new Set<Action>(["reject", "suspend"]);

/** Admin row actions for a gym: release, reject, suspend or reactivate it, and give it an owner by e-mail. */
export function GymAdminActions({ id, status, hasOwner, onSaved }: { id: string; status: string; hasOwner: boolean; onSaved: () => void }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [reasonFor, setReasonFor] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  async function send(body: Record<string, unknown>) {
    setPending(true); setMessage("");
    try {
      const response = await fetch("/api/admin/gyms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gymId: id, ...body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Die Änderung konnte nicht gespeichert werden.");
      setReasonFor(null); setReason(""); setEmail(""); onSaved();
    } catch (failure) { setMessage(errorText(failure, "Die Änderung konnte nicht gespeichert werden.")); }
    finally { setPending(false); }
  }
  function act(action: Action) {
    if (needsReason.has(action)) { setReasonFor(action); setMessage(""); return; }
    if (action === "approve" && !window.confirm(hasOwner ? "Studio freigeben? Es erscheint für Mitglieder, und Check-ins werden möglich." : "Studio ohne Inhaber freigeben? Es erscheint für Mitglieder; QR-Anzeige und Profil pflegt dann nur ein Admin.")) return;
    void send({ action });
  }
  const buttons: Array<[Action, string, string]> = status === "approved" ? [["suspend", "Sperren", "ui-btn-danger"]]
    : status === "suspended" ? [["reactivate", "Wieder freigeben", "ui-btn-primary"], ["reject", "Endgültig ablehnen", "ui-btn-danger"]]
    : status === "rejected" ? []
    : [["approve", "Freigeben", "ui-btn-primary"], ...(status === "pending" ? [["review", "In Prüfung nehmen", "ui-btn-ghost"] as [Action, string, string]] : []), ["reject", "Ablehnen", "ui-btn-danger"]];
  return <div className="gym-admin-actions">
    {buttons.length ? <div className="ui-actions">{buttons.map(([action, label, tone]) => <button key={action} className={`ui-btn ${tone}`} disabled={pending} onClick={() => act(action)}>{label}</button>)}</div> : <span className="ui-muted">Abgelehnt. Der Status lässt sich nicht mehr ändern.</span>}
    {reasonFor && <form className="partner-form" onSubmit={event => { event.preventDefault(); void send({ action: reasonFor, reason }); }}>
      <label>{reasonFor === "suspend" ? "Grund für die Sperre" : "Grund für die Ablehnung"}<input value={reason} onChange={event => setReason(event.target.value)} required minLength={3} maxLength={500} placeholder="Steht im Systemprotokoll" /></label>
      <p className="ui-muted">{reasonFor === "suspend" ? "Gesperrte Studios verschwinden für Mitglieder, und Check-ins sind dort nicht mehr möglich. Das Team behält seinen Zugang." : "Abgelehnte Studios bleiben abgelehnt."}</p>
      <div className="ui-actions"><button className="ui-btn ui-btn-danger" disabled={pending}>{reasonFor === "suspend" ? "Sperren" : "Ablehnen"}</button><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setReasonFor(null)}>Abbrechen</button></div>
    </form>}
    {status !== "rejected" && <form className="partner-form gym-owner-form" onSubmit={event => { event.preventDefault(); void send({ action: "assign_owner", email }); }}>
      <label>{hasOwner ? "Weiteren Inhaber hinzufügen" : "Inhaber zuweisen"}<input type="email" value={email} onChange={event => setEmail(event.target.value)} required maxLength={254} placeholder="E-Mail eines registrierten Kontos" /></label>
      <div className="ui-actions"><button className="ui-btn ui-btn-ghost" disabled={pending || !email}>Zuweisen</button></div>
    </form>}
    {message && <p role="alert" className="ui-error-text">{message}</p>}
  </div>;
}
