"use client";
import { errorText } from "@/lib/error-text";
import { useState } from "react";
import { gymOnboardingSchema, memberOnboardingSchema } from "@/lib/schemas/onboarding";

const LABELS: Record<string, string> = { name: "Gym-Name", address: "Adresse", city: "Ort", postalCode: "Postleitzahl", description: "Beschreibung", fullName: "Name", email: "E-Mail-Adresse" };

/** With `embedded` the form starts open (e.g. inside a drawer) and closing calls `onClose`. */
export function OnboardingWizard({ kind, onSaved, embedded = false, onClose }: { kind: "gym" | "member"; onSaved: () => void; embedded?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(embedded);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);
  const [fields, setFields] = useState({ name: "", address: "", city: "", postalCode: "", description: "", fullName: "", email: "" });
  const [requestId, setRequestId] = useState(() => embedded ? crypto.randomUUID() : "");
  function begin() { setRequestId(crypto.randomUUID()); setStep(1); setMessage(""); setDone(false); setOpen(true); }
  const payload = kind === "gym" ? { requestId, name: fields.name, address: fields.address, city: fields.city, postalCode: fields.postalCode, description: fields.description } : { fullName: fields.fullName, email: fields.email };
  function validate() {
    const result = (kind === "gym" ? gymOnboardingSchema : memberOnboardingSchema).safeParse(payload);
    if (!result.success) { setMessage(`Bitte prüfen: ${[...new Set(result.error.issues.map(issue => LABELS[String(issue.path[0])] ?? "Angaben"))].join(", ")}.`); return false; }
    setMessage(""); return true;
  }
  async function save() {
    if (!validate() || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/onboarding?kind=${kind}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setMessage(data.message); setDone(true); onSaved();
    } catch (error) { setMessage(errorText(error, "Speicherung konnte nicht bestätigt werden.")); }
    finally { setBusy(false); }
  }
  const input = (key: keyof typeof fields, label: string, type = "text") => <label key={key}>{label}<input type={type} value={fields[key]} required={key !== "description"} maxLength={key === "description" ? 2000 : key === "email" ? 254 : 200} onChange={event => setFields(value => ({ ...value, [key]: event.target.value }))} /></label>;
  return <section style={embedded ? undefined : { marginBottom: 24 }}>
    {!open ? <button className="button button-dark" onClick={begin}>{kind === "gym" ? "+ Neues Gym aufnehmen" : "+ Mitglied einladen"}</button> :
      <form className="partner-form" onSubmit={event => { event.preventDefault(); if (step === 1 && validate()) setStep(2); else if (step === 2) void save(); }}>
        <h3>{embedded ? "" : `${kind === "gym" ? "Gym aufnehmen" : "Mitglied einladen"} · `}{done ? "Ergebnis" : `Schritt ${step} von 2`}</h3>
        {!done && step === 1 && <>{kind === "gym" ? <>{input("name", "Gym-Name")}{input("address", "Strasse und Hausnummer")}{input("postalCode", "Postleitzahl")}{input("city", "Ort")}{input("description", "Beschreibung (optional)")}</> : <>{input("fullName", "Vor- und Nachname")}{input("email", "E-Mail-Adresse", "email")}</>}</>}
        {!done && step === 2 && <><h4>Angaben prüfen</h4><dl>{Object.entries(payload).filter(([key]) => key !== "requestId").map(([key, value]) => <div key={key}><dt>{LABELS[key]}</dt><dd>{value || "—"}</dd></div>)}</dl>
          <p>{kind === "gym" ? "Gym und Hauptstandort werden gemeinsam in Supabase gespeichert. Das Gym bleibt zunächst in Prüfung. Betreiberzugang und Freigabe erfolgen separat." : "Eine echte Einladungs-E-Mail wird versendet. Kein gemeinsames Passwort und keine automatische Abo-Buchung. Lade nur Personen ein, die dem zugestimmt haben."}</p></>}
        {message && <p role="status">{message}</p>}
        {!done && <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{step === 2 && <button type="button" className="button button-outline" disabled={busy} onClick={() => setStep(1)}>Zurück</button>}<button className="button button-lime" disabled={busy}>{busy ? "Wird verarbeitet …" : step === 1 ? "Weiter zur Prüfung" : kind === "gym" ? "Gym speichern" : "Einladung senden"}</button></div>}
        <button type="button" className="text-action" disabled={busy} onClick={() => embedded ? onClose?.() : setOpen(false)}>{done ? "Schliessen" : "Abbrechen"}</button>
      </form>}
  </section>;
}
