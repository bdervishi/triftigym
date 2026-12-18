"use client";

import { useCallback, useEffect, useState } from "react";
import { HeartPulse } from "lucide-react";
import { usePresentation } from "@/components/presentation-context";
import { Badge, Card } from "@/components/portal/ui";
import { formatDate } from "@/lib/portal/format";
import { HEALTH_EXPORT_CONSENT_VERSION } from "@/lib/health-export";

type Status = { available: boolean; consent: { version: string; granted_at: string } | null };
const ERRORS: Record<string, string> = {
  health_export_not_installed: "Der Trainings-Export ist noch nicht eingerichtet.",
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
  unauthorized: "Bitte melde dich erneut an.",
};

/** Member profile: consent for writing completed trainings into Apple Health and Health Connect. */
export function HealthExportCard() {
  const presenting = usePresentation();
  const [live, setLive] = useState<Status | null>(null);
  const [demo, setDemo] = useState<Status>({ available: true, consent: null });
  const [agreed, setAgreed] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = presenting ? demo : live;

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/health-export", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (response.ok) setLive({ available: body.available !== false, consent: body.consent ?? null });
      else setError(ERRORS[body.error] ?? "Status konnte nicht geladen werden.");
    } catch { setError("Status konnte nicht geladen werden."); }
  }, []);
  useEffect(() => { if (!presenting) void load(); }, [load, presenting]);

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
      }
      setAgreed(false); setConfirmRevoke(false);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Speichern fehlgeschlagen."); }
    finally { setBusy(false); }
  }

  const on = Boolean(status?.consent);
  return <Card title={<><HeartPulse size={17} aria-hidden="true" /> Trainings an Apple Health und Health Connect</>}
    action={status?.available ? <Badge tone={on ? "good" : "neutral"}>{on ? "Erlaubt" : "Aus"}</Badge> : undefined}>
    <div className="pc-consent">
      <p>Gymora kann deine abgeschlossenen Trainings in Apple Health (iPhone) oder Health Connect (Android) eintragen. So siehst du sie neben deinen anderen Aktivitäten.</p>
      <ul>
        <li><b>Übertragen werden:</b> Studio, Ort, Beginn, Ende und Dauer jedes abgeschlossenen Trainings.</li>
        <li><b>Nur in eine Richtung.</b> Gymora liest aus Apple Health und Health Connect nichts aus, auch keinen Puls und keine Schritte.</li>
        <li><b>Der Export läuft in der Gymora-App</b> für iPhone und Android. Die App ist in Vorbereitung; deine Freigabe gilt, sobald du sie nutzt.</li>
        <li><b>Widerruf jederzeit</b> hier. Bereits eingetragene Trainings bleiben in Apple Health bzw. Health Connect, bis du sie dort löschst.</li>
      </ul>
      {presenting && <p className="ui-note">Vorführung: Die Freigabe wird nicht gespeichert.</p>}
      {!status && !error && <p className="ui-muted">Status wird geladen …</p>}
      {status && !status.available && <p className="ui-note">Der Trainings-Export ist noch nicht eingerichtet.</p>}
      {status?.available && !on && <>
        <label className="pc-check"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> Ich bin einverstanden, dass die Gymora-App meine abgeschlossenen Trainings wie beschrieben in Apple Health bzw. Health Connect einträgt (Version {HEALTH_EXPORT_CONSENT_VERSION}).</label>
        <p><button type="button" className="ui-btn ui-btn-primary" disabled={!agreed || busy} onClick={() => void act("grant_consent")}>Export erlauben</button></p>
      </>}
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
