"use client";

import { errorText } from "@/lib/error-text";
import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Card, DefinitionList, EmptyState, Skeleton } from "@/components/portal/ui";
import { GymPageEditor } from "@/components/portal/gym-page-editor";
import { statusInfo } from "@/lib/portal/status";
import { WEEKDAYS, type Weekday } from "@/lib/domain/gym-profile";

type Gym = { id: string; name: string; status: string; description: string; address: string; postalCode: string; city: string; phone: string; website: string; openingHours: Partial<Record<Weekday, string>>; canEdit: boolean };

/** Studio profile for owners: what members see about the studio, plus the opening hours of the main location. */
export function GymProfileEditor() {
  const [gyms, setGyms] = useState<Gym[] | null>(null);
  const [ready, setReady] = useState(true);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/gym/profile", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setGyms(body.gyms); setReady(body.ready !== false); setError("");
    } catch (failure) { setError(failure instanceof Error && failure.message ? failure.message : "Studio-Profil konnte nicht geladen werden."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (error) return <div role="alert" className="ui-alert tone-alert"><p>{error}</p><button className="ui-btn ui-btn-ghost" onClick={() => void load()}>Erneut versuchen</button></div>;
  if (!gyms) return <Skeleton rows={6} />;
  if (!gyms.length) return <EmptyState title="Noch kein Studio">Sobald Gymora dein Studio freigegeben hat, pflegst du hier sein Profil.</EmptyState>;
  return <div className="gym-profile-list">
    {!ready && <p className="ui-note">Das Bearbeiten wird verfügbar, sobald Migration 0028 eingespielt ist.</p>}
    {gyms.map(gym => <Fragment key={gym.id}><GymProfileCard gym={gym} onSaved={load} />{gym.canEdit && <GymPageEditor gymId={gym.id} gymName={gym.name} />}</Fragment>)}
  </div>;
}

function GymProfileCard({ gym, onSaved }: { gym: Gym; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const status = statusInfo("gym", gym.status);
  // Signal colour is for whoever has to act: during the review that is Gymora, not the studio.
  const info = status.tone === "warn" ? { ...status, tone: "info" as const } : status;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const openingHours = Object.fromEntries(WEEKDAYS.map(([key]) => [key, text(`hours-${key}`)]));
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/gym/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        gymId: gym.id, description: text("description"), address: text("address"), postalCode: text("postalCode"), city: text("city"), phone: text("phone"), website: text("website"), openingHours,
      }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Das Profil konnte nicht gespeichert werden.");
      setMessage({ tone: "ok", text: "Gespeichert. Mitglieder sehen die Angaben ab sofort." });
      onSaved();
    } catch (failure) { setMessage({ tone: "error", text: errorText(failure, "Das Profil konnte nicht gespeichert werden.") }); }
    finally { setBusy(false); }
  }
  const title = <>{gym.name} <Badge tone={info.tone}>{info.label}</Badge></>;
  if (!gym.canEdit) return <Card title={title}>
    <DefinitionList items={[
      { label: "Adresse", value: [gym.address, [gym.postalCode, gym.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—" },
      { label: "Telefon", value: gym.phone || "—" }, { label: "Website", value: gym.website || "—" },
      { label: "Öffnungszeiten", value: WEEKDAYS.map(([key, label]) => `${label.slice(0, 2)} ${gym.openingHours[key] ?? "geschlossen"}`).join(" · ") },
    ]} />
    <p className="ui-muted">Das Profil bearbeitet der Inhaber des Studios.</p>
  </Card>;
  return <Card title={title}>
    <form className="partner-form gym-profile-form" onSubmit={save}>
      <label>Beschreibung für Mitglieder<textarea name="description" maxLength={2000} rows={4} defaultValue={gym.description} placeholder="Was bietet dein Studio? Bereiche, Kurse, Besonderheiten." /></label>
      <div className="gym-profile-row">
        <label>Strasse und Nr.<input name="address" required minLength={3} maxLength={200} defaultValue={gym.address} autoComplete="street-address" /></label>
        <label>PLZ<input name="postalCode" required pattern="[0-9]{4}" inputMode="numeric" maxLength={4} defaultValue={gym.postalCode} autoComplete="postal-code" /></label>
        <label>Ort<input name="city" required minLength={2} maxLength={100} defaultValue={gym.city} autoComplete="address-level2" /></label>
      </div>
      <div className="gym-profile-row is-two">
        <label>Telefon<input name="phone" type="tel" maxLength={30} defaultValue={gym.phone} placeholder="+41 …" /></label>
        <label>Website<input name="website" type="url" maxLength={210} defaultValue={gym.website} placeholder="https://…" /></label>
      </div>
      <fieldset className="gym-hours"><legend>Öffnungszeiten</legend>
        <p className="ui-muted">Zum Beispiel „06:00-22:00“ oder „08:00-12:00, 14:00-18:00“. Leer lassen, wenn geschlossen.</p>
        {WEEKDAYS.map(([key, label]) => <label key={key}><span>{label}</span><input name={`hours-${key}`} maxLength={40} defaultValue={gym.openingHours[key] ?? ""} placeholder="geschlossen" /></label>)}
      </fieldset>
      {message && <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "ui-error-text" : "ui-muted"}>{message.text}</p>}
      <div className="ui-actions"><button className="ui-btn ui-btn-primary" disabled={busy}>{busy ? "Speichern …" : "Profil speichern"}</button></div>
    </form>
  </Card>;
}
