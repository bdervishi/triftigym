"use client";
import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Star, Trash2 } from "lucide-react";
import { Card, Skeleton } from "@/components/portal/ui";
import { downscalePhoto } from "@/lib/portal/downscale-photo";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { AMENITIES, MAX_GYM_PHOTOS, type GymPage } from "@/lib/domain/gym-page";

async function change(body: Record<string, unknown>) {
  const response = await fetch("/api/gym/page", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Das hat nicht geklappt.");
  return result;
}

/** Photos and amenities of the studio page, for owners and admins. Photos are saved at once, amenities with the button. */
export function GymPageEditor({ gymId, gymName }: { gymId: string; gymName: string }) {
  const [gym, setGym] = useState<GymPage | null>(null);
  const [ready, setReady] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async (first = false) => {
    try {
      const response = await fetch(`/api/gyms/${gymId}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setGym(body.gym); setReady(body.ready);
      // Later reloads follow a photo change and must not drop unsaved ticks.
      if (first) setChosen(body.gym.amenities);
    } catch (failure) { setMessage({ tone: "error", text: failure instanceof Error && failure.message ? failure.message : "Die Studio-Seite konnte nicht geladen werden." }); }
  }, [gymId]);
  useEffect(() => { void load(true); }, [load]);
  async function run(work: () => Promise<string>) {
    setBusy(true); setMessage(null);
    try { setMessage({ tone: "ok", text: await work() }); }
    catch (failure) { setMessage({ tone: "error", text: errorText(failure, "Das hat nicht geklappt.") }); }
    finally { setBusy(false); await load(); }
  }
  const add = (files: File[]) => run(async () => {
    const room = MAX_GYM_PHOTOS - (gym?.photos.length ?? 0);
    for (const file of files.slice(0, room)) {
      const blob = await downscalePhoto(file).catch(() => { throw new Error(`„${file.name}“ konnte nicht gelesen werden. Bitte ein JPG- oder PNG-Bild wählen.`); });
      const { path, token, bucket } = await change({ action: "upload_url", gym_id: gymId });
      const { error } = await createBrowserSupabaseClient().storage.from(bucket).uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" });
      if (error) throw new Error("Das Foto konnte nicht hochgeladen werden.");
      await change({ action: "register", gym_id: gymId, path });
    }
    return files.length > room ? `Es sind höchstens ${MAX_GYM_PHOTOS} Fotos möglich. Die übrigen wurden nicht hochgeladen.` : "Fotos gespeichert.";
  });
  if (!gym) return message ? <p role="alert" className="ui-error-text">{message.text}</p> : <Skeleton rows={3} />;
  if (!ready) return null;
  return <Card title={`Fotos und Ausstattung: ${gymName}`} className="gp-editor">
    <p className="ui-muted">Das sehen Mitglieder auf der Seite deines Studios. Bitte nur eigene Fotos und keine erkennbaren Personen ohne deren Einverständnis.</p>
    <div className="gp-edit-photos">
      {gym.photos.map((photo, index) => <figure key={photo.id}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo.url ? <img src={photo.url} alt={`Foto ${index + 1}`} loading="lazy" /> : <span className="ui-muted">Foto nicht verfügbar</span>}
        <figcaption>
          {photo.cover ? <b>Titelbild</b> : <button type="button" className="ui-btn ui-btn-ghost" disabled={busy} onClick={() => void run(async () => { await change({ action: "cover", photo_id: photo.id }); return "Titelbild geändert."; })}><Star size={14} />Titelbild</button>}
          <button type="button" className="ui-btn ui-btn-ghost" aria-label={`Foto ${index + 1} löschen`} disabled={busy} onClick={() => { if (window.confirm("Foto löschen?")) void run(async () => { await change({ action: "delete", photo_id: photo.id }); return "Foto gelöscht."; }); }}><Trash2 size={14} /></button>
        </figcaption>
      </figure>)}
      {gym.photos.length < MAX_GYM_PHOTOS && <button type="button" className="gp-add" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={20} />{busy ? "Bitte warten …" : "Fotos hinzufügen"}</button>}
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length) void add(files); }} />
    <fieldset className="gp-choices"><legend>Ausstattung</legend>
      {AMENITIES.map(([key, label]) => <label key={key}><input type="checkbox" checked={chosen.includes(key)} onChange={event => setChosen(event.target.checked ? [...chosen, key] : chosen.filter(item => item !== key))} />{label}</label>)}
    </fieldset>
    {message && <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "ui-error-text" : "ui-muted"}>{message.text}</p>}
    <div className="ui-actions"><button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void run(async () => { await change({ action: "amenities", gym_id: gymId, amenities: chosen }); return "Ausstattung gespeichert."; })}>Ausstattung speichern</button></div>
  </Card>;
}
