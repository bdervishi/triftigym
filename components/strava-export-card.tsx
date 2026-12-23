"use client";

import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { usePresentation } from "@/components/presentation-context";
import { Badge, Card } from "@/components/portal/ui";
import { formatDate } from "@/lib/portal/format";

// Must match STRAVA_CONSENT_VERSION in lib/strava/config.ts (server only, so repeated here).
const CONSENT_VERSION = "2026-12-18";

type Connection = { athlete_id: number; only_me: boolean; connected_at: string; last_sync_at: string | null; last_error: string | null; exported: number; consent_current: boolean };
type Status = { available: boolean; connection: Connection | null };
type Outcome = { status: "not_connected" | "consent_outdated" | "disconnected" | "done" | "stopped"; exported?: number; reason?: string };

const RETURN_TEXT: Record<string, string> = {
  connected: "Strava ist verbunden. Neue Trainings erscheinen ab jetzt nach dem Check-out in Strava.",
  denied: "Die Verbindung mit Strava wurde nicht erlaubt.",
  scope_missing: "In Strava fehlt die Erlaubnis, Aktivitäten anzulegen. Bitte nochmals verbinden und das Häkchen dafür gesetzt lassen.",
  expired: "Die Anfrage ist abgelaufen. Bitte nochmals verbinden.",
  other_account: "Du bist mit einem anderen Gymora-Konto angemeldet. Bitte mit dem richtigen Konto nochmals verbinden.",
  athlete_in_use: "Dieses Strava-Konto ist schon mit einem anderen Gymora-Konto verbunden.",
  not_configured: "Der Strava-Export ist noch nicht eingerichtet.",
  failed: "Strava konnte nicht verbunden werden. Bitte später nochmals versuchen.",
};
const ERRORS: Record<string, string> = {
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Bitte melde dich erneut an.",
  strava_not_configured: "Der Strava-Export ist noch nicht eingerichtet.",
};

function outcomeText(outcome: Outcome): string {
  if (outcome.status === "disconnected") return "Strava hat den Zugang von Gymora beendet. Die Verbindung ist gelöscht.";
  if (outcome.status === "not_connected") return "Strava ist nicht verbunden.";
  if (outcome.status === "consent_outdated") return "Bitte Strava neu verbinden: Der Text der Einwilligung hat sich geändert.";
  const count = outcome.exported ?? 0;
  const sent = count === 0 ? "" : count === 1 ? "1 Training übertragen. " : `${count} Trainings übertragen. `;
  if (outcome.status === "stopped") return `${sent}${outcome.reason === "rate_limited" ? "Strava nimmt gerade keine weiteren Trainings an. Der Rest folgt automatisch." : "Strava hat ein Training nicht angenommen. Gymora versucht es später nochmals."}`;
  return count === 0 ? "Alles übertragen. Es gibt keine neuen Trainings." : sent.trim();
}

/** Member profile: optional export of completed trainings to the member's own Strava account. */
export function StravaExportCard() {
  const presenting = usePresentation();
  const [live, setLive] = useState<Status | null>(null);
  const [demo, setDemo] = useState<Status>({ available: true, connection: null });
  const [agreed, setAgreed] = useState(false);
  const [onlyMe, setOnlyMe] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const status = presenting ? demo : live;

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/strava", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.ok) setLive({ available: body.available === true, connection: body.connection ?? null });
      else setError(ERRORS[body.error] ?? "Status konnte nicht geladen werden.");
    } catch { setError("Status konnte nicht geladen werden."); }
  }, []);

  useEffect(() => {
    if (presenting) return;
    void load();
    // Back from Strava's authorization page: show the result once and clean the address.
    const params = new URLSearchParams(window.location.search);
    const result = params.get("strava");
    if (result) {
      (result === "connected" ? setMessage : setError)(RETURN_TEXT[result] ?? RETURN_TEXT.failed);
      params.delete("strava");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    }
    // The app may finish the Strava login in the system browser: reload when the member comes back.
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load, presenting]);

  async function post(body: Record<string, unknown>) {
    const response = await fetch("/api/strava", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(ERRORS[result.error] ?? "Das hat nicht geklappt. Bitte später nochmals versuchen.");
    return result;
  }

  async function run(task: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await task(); } catch (failure) { setError(errorText(failure, "Das hat nicht geklappt.")); } finally { setBusy(false); }
  }

  const connect = () => run(async () => {
    if (presenting) {
      setDemo({ available: true, connection: { athlete_id: 1, only_me: onlyMe, connected_at: new Date().toISOString(), last_sync_at: null, last_error: null, exported: 0, consent_current: true } });
      setMessage(RETURN_TEXT.connected);
      return;
    }
    const { url } = await post({ action: "connect", version: CONSENT_VERSION, only_me: onlyMe });
    window.location.assign(url);
  });
  const sync = () => run(async () => {
    if (presenting) { setMessage("Alles übertragen. Es gibt keine neuen Trainings."); return; }
    setMessage("Trainings werden übertragen …");
    setMessage(outcomeText(await post({ action: "sync" })));
    await load();
  });
  const changeVisibility = (value: boolean) => run(async () => {
    if (presenting) { setDemo(current => ({ ...current, connection: current.connection && { ...current.connection, only_me: value } })); return; }
    await post({ action: "settings", only_me: value });
    await load();
  });
  const disconnect = () => run(async () => {
    if (!presenting) await post({ action: "disconnect" });
    else setDemo({ available: true, connection: null });
    setConfirmDisconnect(false); setAgreed(false);
    await (presenting ? Promise.resolve() : load());
    setMessage("Verbindung getrennt. Gymora hat deine Strava-Konto-ID, die Zugangsschlüssel und die Liste der übertragenen Trainings gelöscht. Bereits übertragene Trainings bleiben in Strava, bis du sie dort löschst.");
  });

  // Until Trifti has registered the Strava app, the card stays hidden for members.
  if (!presenting && live && !live.available && !message && !error) return null;
  const connection = status?.connection ?? null;
  return <Card title={<><Share2 size={17} aria-hidden="true" /> Trainings an Strava</>}
    action={status?.available ? <Badge tone={connection ? "good" : "neutral"}>{connection ? "Verbunden" : "Aus"}</Badge> : undefined}>
    <div className="pc-consent" id="strava">
      <p>Wenn du möchtest, trägt Gymora deine abgeschlossenen Trainings als Aktivität «Krafttraining» in dein eigenes Strava-Konto ein.</p>
      <ul>
        <li><b>An Strava gehen:</b> Titel «Training bei …», Studio und Ort, Beginn und Dauer jedes Trainings ab dem Verbinden. Nutzt du den Kamera-Coach, kommen Übung und Wiederholungen pro Satz in die Beschreibung, aber keine Formhinweise.</li>
        <li><b>Von Strava speichert Gymora nur:</b> deine Strava-Konto-ID und die Zugangsschlüssel (verschlüsselt), damit Gymora Aktivitäten anlegen kann. Gymora liest keine Aktivitäten aus Strava.</li>
        <li><b>Sichtbarkeit:</b> wie in deinem Strava-Konto eingestellt, oder auf Wunsch «Nur ich».</li>
        <li><b>Trennen jederzeit</b> hier oder in Strava unter Einstellungen, Meine Apps. Dann löscht Gymora sofort alle Strava-Daten zu dir und bestätigt es dir hier. Bereits übertragene Trainings löschst du in Strava.</li>
        <li><b>Strava ist ein eigener Dienst.</b> Was in deinem Strava-Konto steht, regelt die Datenschutzerklärung von Strava. Fragen zum Export: siehe <a href="/privacy">Datenschutzhinweis</a>.</li>
      </ul>
      {presenting && <p className="ui-note">Vorführung: Es wird nichts mit Strava verbunden.</p>}
      {!status && !error && <p className="ui-muted">Status wird geladen …</p>}
      {status && !status.available && <p className="ui-note">Der Strava-Export ist noch nicht eingerichtet.</p>}
      {status?.available && !connection && <>
        <label className="pc-check"><input type="checkbox" checked={onlyMe} onChange={event => setOnlyMe(event.target.checked)} /> In Strava nur für mich sichtbar («Nur ich»)</label>
        <label className="pc-check"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> Ich bin einverstanden, dass Gymora meine abgeschlossenen Trainings wie beschrieben in mein Strava-Konto einträgt (Version {CONSENT_VERSION}).</label>
        <p><button type="button" className="strava-connect" disabled={!agreed || busy} onClick={() => void connect()} aria-label="Connect with Strava">
          {/* Official "Connect with Strava" button (Strava API Brand Guidelines), unchanged. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/strava/connect-with-strava-orange.svg" alt="" width={237} height={48} />
        </button></p>
      </>}
      {status?.available && connection && <>
        {!connection.consent_current && <p className="ui-note">Der Text der Einwilligung hat sich geändert. Bitte trenne die Verbindung und verbinde Strava neu, damit weiter übertragen wird.</p>}
        <p>
          Verbunden seit {formatDate(connection.connected_at)}. {connection.exported === 1 ? "1 Training übertragen" : `${connection.exported} Trainings übertragen`}
          {connection.last_sync_at ? `, zuletzt am ${formatDate(connection.last_sync_at)}` : ""}.{" "}
          {!presenting && <a className="strava-link" href={`https://www.strava.com/athletes/${connection.athlete_id}`} target="_blank" rel="noreferrer">View on Strava</a>}
        </p>
        {connection.last_error && <p className="ui-note">Beim letzten Übertragen hat Strava ein Training nicht angenommen. Gymora versucht es automatisch nochmals.</p>}
        <label className="pc-check"><input type="checkbox" checked={connection.only_me} disabled={busy} onChange={event => void changeVisibility(event.target.checked)} /> Neue Trainings in Strava nur für mich sichtbar («Nur ich»)</label>
        <p><button type="button" className="ui-btn ui-btn-primary" disabled={busy || !connection.consent_current} onClick={() => void sync()}>Jetzt übertragen</button>{" "}
          {confirmDisconnect
            ? <>Verbindung trennen? <button type="button" className="pc-link is-danger" disabled={busy} onClick={() => void disconnect()}>Ja, trennen</button> <button type="button" className="pc-link" onClick={() => setConfirmDisconnect(false)}>Nein</button></>
            : <button type="button" className="pc-link" onClick={() => setConfirmDisconnect(true)}>Verbindung trennen</button>}
        </p>
      </>}
      {status?.available && <p className="strava-compatible">Compatible with Strava</p>}
      {message && <p role="status">{message}</p>}
      {error && <p className="pc-error" role="alert">{error}</p>}
    </div>
  </Card>;
}
