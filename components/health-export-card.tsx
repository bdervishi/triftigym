"use client";

import { errorText } from "@/lib/error-text";
import { useCallback, useEffect, useState } from "react";
import { HeartPulse } from "lucide-react";
import { usePresentation } from "@/components/presentation-context";
import { Badge, Card } from "@/components/portal/ui";
import { formatDate } from "@/lib/portal/format";
import { HEALTH_EXPORT_CONSENT_VERSION } from "@/lib/health-export";
import type { SyncOutcome } from "@/lib/health-export-sync";
import { GymoraHealth, hasNativeHealth, healthAppName, type HealthAuthorization } from "@/lib/native/gymora-health";
import { runHealthSync } from "@/lib/native/run-health-sync";

type Status = { available: boolean; consent: { version: string; granted_at: string } | null; account?: string };
const ERRORS: Record<string, string> = {
  health_export_not_installed: "Der Trainings-Export ist noch nicht eingerichtet.",
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Bitte melde dich erneut an.",
};

function outcomeText(outcome: SyncOutcome | null, app: string): string {
  if (!outcome) return "";
  if (outcome.status === "consent_required") return "Der Export ist nicht erlaubt.";
  if (outcome.status === "failed") return outcome.code === "not_saved"
    ? `${app} hat ein Training nicht gespeichert. Bitte die App offen lassen und nochmals übertragen.`
    : `Ein Training konnte nicht in ${app} eingetragen werden. Bitte später nochmals übertragen.`;
  return outcome.written === 0 ? "Alles übertragen. Es gibt keine neuen Trainings." : outcome.written === 1 ? "1 Training übertragen." : `${outcome.written} Trainings übertragen.`;
}

/** Member profile: consent for writing completed trainings into Apple Health and Health Connect, and the export itself in the app. */
export function HealthExportCard() {
  const presenting = usePresentation();
  const [live, setLive] = useState<Status | null>(null);
  const [demo, setDemo] = useState<Status>({ available: true, consent: null });
  const [agreed, setAgreed] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Inside the Gymora app: the device's health app and whether Gymora may write workouts there.
  const [native, setNative] = useState(false);
  const [authorization, setAuthorization] = useState<HealthAuthorization | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const status = presenting ? demo : live;
  const app = native ? healthAppName() : "Apple Health";
  const android = native && app === "Health Connect";

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/health-export", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.ok) setLive({ available: body.available !== false, consent: body.consent ?? null, account: body.account });
      else setError(ERRORS[body.error] ?? "Status konnte nicht geladen werden.");
    } catch { setError("Status konnte nicht geladen werden."); }
  }, []);
  useEffect(() => { if (!presenting) void load(); }, [load, presenting]);
  useEffect(() => {
    if (presenting || !hasNativeHealth()) return;
    setNative(true);
    GymoraHealth.authorizationStatus().then(result => setAuthorization(result.status)).catch(() => setAuthorization("unavailable"));
  }, [presenting]);

  const transfer = useCallback(async (account: string | undefined) => {
    if (!account) return;
    setSyncMessage("Trainings werden übertragen …");
    try { setSyncMessage(outcomeText(await runHealthSync(account), healthAppName())); }
    catch { setSyncMessage("Übertragen fehlgeschlagen. Bitte später nochmals versuchen."); }
  }, []);

  const connect = useCallback(async (account: string | undefined) => {
    try {
      const result = await GymoraHealth.requestAuthorization();
      setAuthorization(result.status);
      if (result.status === "authorized") await transfer(account);
    } catch { setError(`${healthAppName()} konnte nicht verbunden werden.`); }
  }, [transfer]);

  async function act(action: "grant_consent" | "revoke_consent") {
    setBusy(true); setError("");
    try {
      if (presenting) {
        // Presentation: only the view changes, nothing is stored.
        setDemo({ available: true, consent: action === "grant_consent" ? { version: HEALTH_EXPORT_CONSENT_VERSION, granted_at: new Date().toISOString() } : null });
      } else {
        const response = await fetch("/api/health-export", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action === "grant_consent" ? { action, version: HEALTH_EXPORT_CONSENT_VERSION } : { action }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(ERRORS[body.error] ?? "Speichern fehlgeschlagen.");
        await load();
        setSyncMessage("");
        // In the app, allowing the export goes straight on to the health app's own permission screen.
        if (action === "grant_consent" && native) await connect(live?.account);
      }
      setAgreed(false); setConfirmRevoke(false);
    } catch (failure) { setError(errorText(failure, "Speichern fehlgeschlagen.")); }
    finally { setBusy(false); }
  }

  const on = Boolean(status?.consent);
  return <Card title={<><HeartPulse size={17} aria-hidden="true" /> Trainings an Apple Health und Health Connect</>}
    action={status?.available ? <Badge tone={on ? "good" : "neutral"}>{on ? "Erlaubt" : "Aus"}</Badge> : undefined}>
    <div className="pc-consent">
      <p>Gymora kann deine abgeschlossenen Trainings in Apple Health (iPhone) oder Health Connect (Android) eintragen. So siehst du sie neben deinen anderen Aktivitäten.</p>
      <ul>
        <li><b>Übertragen werden:</b> Studio, Ort, Beginn, Ende und Dauer jedes abgeschlossenen Trainings. Nutzt du den Kamera-Coach, kommen pro Satz Übung, Wiederholungen und Zeit dazu, aber keine Formhinweise.</li>
        <li><b>Nur in eine Richtung.</b> Gymora liest aus Apple Health und Health Connect nichts aus, auch keinen Puls und keine Schritte.</li>
        {!native && <li><b>Der Export läuft in der Gymora-App.</b> Die Apps für iPhone und Android sind in Vorbereitung. Deine Freigabe gilt, sobald du eine davon nutzt.</li>}
        <li><b>Widerruf jederzeit</b> hier. Bereits eingetragene Trainings bleiben in Apple Health bzw. Health Connect, bis du sie dort löschst.</li>
      </ul>
      {presenting && <p className="ui-note">Vorführung: Die Freigabe wird nicht gespeichert.</p>}
      {!status && !error && <p className="ui-muted">Status wird geladen …</p>}
      {status && !status.available && <p className="ui-note">Der Trainings-Export ist noch nicht eingerichtet.</p>}
      {status?.available && !on && <>
        <label className="pc-check"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> Ich bin einverstanden, dass die Gymora-App meine abgeschlossenen Trainings wie beschrieben in Apple Health bzw. Health Connect einträgt (Version {HEALTH_EXPORT_CONSENT_VERSION}).</label>
        <p><button type="button" className="ui-btn ui-btn-primary" disabled={!agreed || busy} onClick={() => void act("grant_consent")}>Export erlauben</button></p>
      </>}
      {status?.available && on && native && <div className="hx-native">
        {authorization === "authorized" && <p><button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void transfer(status.account)}>Jetzt übertragen</button></p>}
        {authorization === "not_determined" && <p>Noch ein Schritt: {app} fragt, ob Gymora Trainings eintragen darf.{" "}
          <button type="button" className="ui-btn ui-btn-primary" disabled={busy} onClick={() => void connect(status.account)}>Mit {app} verbinden</button></p>}
        {authorization === "denied" && <p className="ui-note">In {app} darf Gymora noch keine Trainings eintragen. {android ? "Du kannst das in Health Connect unter App-Berechtigungen, Gymora erlauben." : "Du kannst das in der Health-App unter Profil, Apps, Gymora erlauben."}</p>}
        {authorization === "unavailable" && <p className="ui-note">{app} ist auf diesem Gerät nicht verfügbar.{android ? " Unter Android 13 und älter brauchst du dafür die App Health Connect aus dem Play Store." : ""}</p>}
        {syncMessage && <p role="status">{syncMessage}</p>}
      </div>}
      {status?.available && on && <p>
        Erlaubt seit {formatDate(status.consent?.granted_at)}.{" "}
        {confirmRevoke
          ? <>Export beenden? <button type="button" className="pc-link is-danger" disabled={busy} onClick={() => void act("revoke_consent")}>Ja, beenden</button> <button type="button" className="pc-link" onClick={() => setConfirmRevoke(false)}>Nein</button></>
          : <button type="button" className="pc-link" onClick={() => setConfirmRevoke(true)}>Export beenden</button>}
      </p>}
      {error && <p className="pc-error" role="alert">{error}</p>}
    </div>
  </Card>;
}
