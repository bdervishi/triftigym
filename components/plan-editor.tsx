"use client";
import { errorText } from "@/lib/error-text";
import { useState } from "react";
/** With `embedded` the form starts open (e.g. inside a drawer); cancelling or saving calls `onClose`. */
export function PlanEditor({ plan, onSaved, embedded = false, onClose }: { plan?: Record<string, unknown>; onSaved: () => void; embedded?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(embedded);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [id, setId] = useState(() => embedded ? String(plan?.id || crypto.randomUUID()) : "");
  const field = (name: string, label: string, value: unknown, max = 100000, step = "0.01") => <label>{label}<input type="number" name={name} min={name === "minutes" ? 1 : 0} max={max} step={step} required defaultValue={String(value ?? "")} /></label>;
  if (!open) return <button className="button button-outline" onClick={() => { setId(String(plan?.id || crypto.randomUUID())); setMessage(""); setOpen(true); }}>{plan ? "Tarif bearbeiten" : "+ Tarif erstellen"}</button>;
  return <form className="partner-form" onSubmit={async event => {
    event.preventDefault(); setPending(true); setMessage("");
    const values = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/admin/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id, name: values.get("name"), price: Number(values.get("price")),
        rewardPerVisit: Number(values.get("reward")), maxReward: Number(values.get("max")),
        minimumSessionMinutes: Number(values.get("minutes")), currency: values.get("currency"),
        active: values.get("active") === "on", expectedUpdatedAt: plan?.updated_at || null,
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setOpen(false); onSaved(); onClose?.();
    } catch (error) { setMessage(errorText(error, "Speicherung fehlgeschlagen.")); }
    finally { setPending(false); }
  }}>
    {!embedded && <h3>{plan ? "Tarif bearbeiten" : "Neuer Tarif"}</h3>}
    <label>Name<input name="name" defaultValue={String(plan?.name || "")} required minLength={2} maxLength={120} /></label>
    {field("price", "Monatspreis (Endpreis inkl. MWST)", plan?.price)}
    {field("reward", "Reward pro gültigem Tag", plan?.reward_per_visit)}
    {field("max", "Maximaler Monatsreward", plan?.max_reward)}
    {field("minutes", "Mindestaufenthalt in Minuten", plan?.minimum_session_minutes ?? 45, 1440, "1")}
    <label>Währung<select name="currency" defaultValue={String(plan?.currency || "CHF")}><option>CHF</option><option>EUR</option><option>USD</option></select></label>
    <label><input type="checkbox" name="active" defaultChecked={plan ? Boolean(plan.active) : true} /> Tarif aktiv</label>
    <p>Maximal ein Geld-Reward pro Tag. Neue Regeln gelten für folgende Check-ins; laufende Trainings behalten ihre gespeicherte Mindestdauer. Deaktivieren stoppt nur neue Buchungen: Bestehende Mitglieder dieses Tarifs zahlen weiter und können weiter einchecken.</p>
    <p>Ein Tarif ohne Stripe-Verknüpfung ist noch nicht online buchbar. Änderungen an Stripe-Preisen benötigen einen separaten Abrechnungswechsel.</p>
    {message && <p role="alert">{message}</p>}
    <button className="button button-lime" disabled={pending}>{pending ? "Wird gespeichert …" : "Tarif speichern"}</button>
    <button type="button" className="text-action" disabled={pending} onClick={() => embedded ? onClose?.() : setOpen(false)}>Abbrechen</button>
  </form>;
}
