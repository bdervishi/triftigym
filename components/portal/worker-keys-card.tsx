"use client";
import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Plus } from "lucide-react";
import { Card } from "@/components/portal/ui";
import { formatDate, formatDateTime } from "@/lib/portal/format";

type Key = { id: string; hint: string; created_at: string; last_used_at: string | null };

/** Camera worker keys of one studio: create (shown once), see when each was used, revoke. */
export function WorkerKeysCard({ gymId, gymName }: { gymId: string; gymName: string }) {
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [created, setCreated] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/live-floor/keys?gym_id=${gymId}`, { cache: "no-store", signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setKeys(body.keys); setError("");
    } catch (failure) { if ((failure as Error).name !== "AbortError") setError(errorText(failure, "Schlüssel konnten nicht geladen werden.")); }
  }, [gymId]);
  useEffect(() => { const controller = new AbortController(); setKeys(null); setCreated(""); setConfirm(""); setError(""); void load(controller.signal); return () => controller.abort(); }, [load]);
  async function change(method: "POST" | "DELETE", payload: object) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/live-floor/keys", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      if (body.created) { setCreated(body.created.key); setCopied(false); }
      setConfirm("");
      await load();
    } catch (failure) { setError(errorText(failure, "Das hat nicht geklappt.")); }
    finally { setBusy(false); }
  }
  return <Card title="Kamera-Schlüssel" className="wk-card" action={<button type="button" className="ui-btn ui-btn-ghost" disabled={busy || !keys} onClick={() => void change("POST", { gym_id: gymId })}><Plus size={15} /> Schlüssel erstellen</button>}>
    <p className="ui-muted">Damit meldet sich der Kamera-Rechner von {gymName} bei Gymora. Der Schlüssel gilt nur für dieses Studio. Auf dem Rechner als <code>LIVE_FLOOR_INGEST_TOKEN</code> eintragen.</p>
    {error && <p role="alert" className="ui-alert tone-alert">{error}</p>}
    {created && <div className="wk-new" role="status">
      <b>Neuer Schlüssel. Jetzt kopieren, er wird nur einmal angezeigt.</b>
      <code>{created}</code>
      <button type="button" className="ui-btn ui-btn-primary" onClick={() => void navigator.clipboard.writeText(created).then(() => setCopied(true), () => setError("Kopieren nicht möglich. Bitte den Schlüssel markieren und von Hand kopieren."))}><Copy size={15} /> {copied ? "Kopiert" : "Kopieren"}</button>
    </div>}
    {keys && (keys.length ? <ul className="wk-list">{keys.map(key => <li key={key.id}>
      <KeyRound size={16} aria-hidden="true" />
      <div><b>endet auf {key.hint}</b><small>Erstellt am {formatDate(key.created_at)} · {key.last_used_at ? `zuletzt benutzt ${formatDateTime(key.last_used_at)}` : "noch nie benutzt"}</small></div>
      {confirm === key.id
        ? <span className="wk-confirm"><button type="button" className="ui-btn ui-btn-danger" disabled={busy} onClick={() => void change("DELETE", { key_id: key.id })}>Wirklich sperren</button><button type="button" className="ui-btn ui-btn-ghost" onClick={() => setConfirm("")}>Abbrechen</button></span>
        : <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setConfirm(key.id)}>Sperren</button>}
    </li>)}</ul> : <p>Noch kein eigener Schlüssel. Bis zum ersten Einsatz gilt der gemeinsame Schlüssel von Gymora.</p>)}
  </Card>;
}
