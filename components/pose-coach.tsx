"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Check, ShieldCheck, Square, Timer } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { Drawer } from "@/components/portal/ui";
import {
  EXERCISES, HINT_KEYS, HINT_TEXT, POSE_CONSENT_VERSION, exerciseLabel, hintTotal, suggestExercise,
  type ExerciseId, type PoseSession,
} from "@/lib/live-floor/pose";

type CoachDevice = { id: string; name: string; category: string; occupancy: string; camera_online?: boolean };
type Info = { available: boolean; consent: { version: string; granted_at: string } | null; active: PoseSession | null; history: PoseSession[] };

const ERRORS: Record<string, string> = {
  camera_offline: "Die Kamera an diesem Gerät sendet gerade nicht. Versuch es gleich nochmals.",
  device_busy: "An diesem Gerät läuft schon ein Satz einer anderen Person.",
  device_not_found: "Dieses Gerät ist nicht verfügbar.",
  consent_required: "Bitte zuerst einwilligen.",
  pose_not_installed: "Wiederholungen zählen ist in diesem Studio noch nicht eingerichtet.",
  invalid_origin: "Anfrage abgelehnt. Bitte Seite neu laden.",
};
const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

function useDemoSession() {
  const [info, setInfo] = useState<Info>({ available: true, consent: null, active: null, history: [] });
  useEffect(() => {
    if (!info.active) return;
    const timer = window.setInterval(() => setInfo(current => {
      if (!current.active) return current;
      const reps = current.active.reps + 1;
      const hint = reps === 4 ? "partial_range" : reps === 7 ? "too_fast" : null;
      const hints = hint ? { ...current.active.hints, [hint]: (current.active.hints[hint] ?? 0) + 1 } : current.active.hints;
      return { ...current, active: { ...current.active, reps: hint === "partial_range" ? reps - 1 : reps, hints, ...(hint ? { last_hint: hint, last_hint_at: new Date().toISOString() } : {}) } };
    }), 2300);
    return () => window.clearInterval(timer);
  }, [info.active]);
  const act = useCallback(async (body: Record<string, unknown>) => {
    setInfo(current => {
      if (body.action === "grant_consent") return { ...current, consent: { version: POSE_CONSENT_VERSION, granted_at: new Date().toISOString() } };
      if (body.action === "revoke_consent") return { available: true, consent: null, active: null, history: [] };
      if (body.action === "start") return { ...current, active: { id: "demo-set", device_id: String(body.device_id), device_name: String(body.device_name ?? "Gerät"), exercise: body.exercise as ExerciseId, status: "active", reps: 0, hints: {}, last_hint: null, last_hint_at: null, started_at: new Date().toISOString(), ended_at: null } };
      if (body.action === "end" && current.active) return { ...current, active: null, history: [{ ...current.active, status: "ended", ended_at: new Date().toISOString() }, ...current.history] };
      return current;
    });
  }, []);
  return { info, act };
}

/** Voluntary repetition counting for members: consent, start a set at a device, live count and hints. */
export function PoseCoach({ devices, demo }: { devices: CoachDevice[]; demo: boolean }) {
  const presenting = usePresentation();
  const simulated = demo || presenting;
  const demoSession = useDemoSession();
  const [live, setLive] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [deviceId, setDeviceId] = useState("");
  const [exercise, setExercise] = useState<ExerciseId | "">("");
  const [now, setNow] = useState(() => Date.now());
  const active = useRef(true);
  const info = simulated ? demoSession.info : live;

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/pose", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (active.current && response.ok) setLive({ available: body.available !== false, consent: body.consent ?? null, active: body.active ?? null, history: body.history ?? [] });
    } catch { /* offline: keep the last state */ }
  }, []);
  useEffect(() => { active.current = true; if (!simulated) void load(); return () => { active.current = false; }; }, [load, simulated]);
  // While a set runs, the count refreshes every 2 seconds.
  useEffect(() => {
    if (simulated || !info?.active) return;
    const timer = window.setInterval(load, 2000);
    return () => window.clearInterval(timer);
  }, [simulated, info?.active, load]);
  useEffect(() => {
    if (!info?.active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [info?.active]);

  const eligible = useMemo(() => devices.filter(device => suggestExercise(device.name, device.category) && device.occupancy !== "offline"), [devices]);
  const chosen = eligible.find(device => device.id === deviceId) ?? null;
  function chooseDevice(id: string) {
    setDeviceId(id);
    const device = eligible.find(item => item.id === id);
    setExercise(device ? suggestExercise(device.name, device.category) ?? "" : "");
  }

  async function act(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      if (simulated) { await demoSession.act(body); return true; }
      const response = await fetch("/api/pose", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { setError(ERRORS[result.error] ?? "Das hat nicht geklappt. Bitte erneut versuchen."); return false; }
      await load();
      return true;
    } catch { setError("Keine Verbindung. Bitte erneut versuchen."); return false; }
    finally { setBusy(false); }
  }

  if (!info || !info.available) return null;
  const set = info.active;
  const freshHint = set?.last_hint && set.last_hint_at && now - Date.parse(set.last_hint_at) < 20_000 ? set.last_hint : null;

  return <section className={`pc ${set ? "is-active" : ""}`} aria-label="Wiederholungen zählen">
    {set ? <>
      <div className="pc-live">
        <div className="pc-count" aria-live="polite"><b>{set.reps}</b><span>{set.reps === 1 ? "Wiederholung" : "Wiederholungen"}</span></div>
        <div className="pc-meta">
          <p className="pc-eyebrow"><i className="pc-rec" /> Satz läuft · {exerciseLabel(set.exercise)}</p>
          <h2>{set.device_name}</h2>
          <p className="pc-timer"><Timer size={15} /> {formatClock(Math.max(0, Math.floor((now - Date.parse(set.started_at)) / 1000)))}</p>
          <div className={`pc-tip ${freshHint ? "is-fresh" : ""}`} role="status">
            {freshHint ? <><b>{HINT_TEXT[freshHint].short}</b> {HINT_TEXT[freshHint].tip}</> : set.reps ? "Saubere Wiederholungen. Weiter so." : "Stell dich ans Gerät und leg los. Gezählt wird ab der ersten vollen Bewegung."}
          </div>
          <ul className="pc-hints">{HINT_KEYS.map(key => <li key={key} className={(set.hints[key] ?? 0) > 0 ? "has" : ""}>{HINT_TEXT[key].short}<b>{set.hints[key] ?? 0}</b></li>)}</ul>
        </div>
        <button type="button" className="pc-stop" disabled={busy} onClick={() => void act({ action: "end", session_id: set.id })}><Square size={16} /> Satz beenden</button>
      </div>
      <p className="pc-note"><ShieldCheck size={14} /> Die Kamera wertet nur die Zone dieses Geräts aus, solange der Satz läuft. Gespeichert werden nur Zahlen. Nach 10 Minuten ohne Bewegung endet der Satz von selbst.</p>
    </> : <>
      <header className="pc-head">
        <div><p className="pc-eyebrow"><Activity size={14} /> Freiwillig · Beta</p><h2>Wiederholungen zählen</h2>
          <p>Die Studiokamera zählt deine Wiederholungen und gibt Hinweise zu Bewegungsumfang, Tempo und Gleichmässigkeit. Nur wenn du einen Satz startest.</p></div>
      </header>
      {!info.consent ? <button type="button" className="pc-primary" onClick={() => { setAgreed(false); setConsentOpen(true); }}>Aktivieren</button> : <>
        <div className="pc-start">
          <label>Gerät<select value={chosen?.id ?? ""} onChange={event => chooseDevice(event.target.value)}>
            <option value="">{eligible.length ? "Gerät wählen" : "Kein passendes Gerät mit Kamera"}</option>
            {eligible.map(device => <option key={device.id} value={device.id}>{device.name}{device.occupancy === "occupied" ? " · belegt" : ""}</option>)}
          </select></label>
          <label>Übung<select value={exercise} onChange={event => setExercise(event.target.value as ExerciseId)} disabled={!chosen}>
            <option value="">Übung wählen</option>
            {EXERCISES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label>
          <button type="button" className="pc-primary" disabled={busy || !chosen || !exercise} onClick={() => void act({ action: "start", device_id: chosen?.id, device_name: chosen?.name, exercise })}>Satz starten</button>
        </div>
        {info.history.length > 0 && <div className="pc-history"><h3>Letzte Sätze</h3><ul>{info.history.slice(0, 5).map(item => <li key={item.id}>
          <span><b>{exerciseLabel(item.exercise)}</b><small>{item.device_name} · {new Date(item.started_at).toLocaleString("de-CH", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small></span>
          <em>{item.reps} Wdh.</em>{hintTotal(item.hints) > 0 && <small className="pc-hint-count">{hintTotal(item.hints)} {hintTotal(item.hints) === 1 ? "Hinweis" : "Hinweise"}</small>}
        </li>)}</ul></div>}
        <p className="pc-consent-line"><Check size={14} /> Eingewilligt am {new Date(info.consent.granted_at).toLocaleDateString("de-CH")} ·{" "}
          {confirmRevoke
            ? <>Widerrufen und Verlauf löschen? <button type="button" className="pc-link is-danger" disabled={busy} onClick={() => void act({ action: "revoke_consent", delete_history: true }).then(() => setConfirmRevoke(false))}>Ja, widerrufen</button> <button type="button" className="pc-link" onClick={() => setConfirmRevoke(false)}>Nein</button></>
            : <button type="button" className="pc-link" onClick={() => setConfirmRevoke(true)}>Einwilligung widerrufen</button>}
        </p>
      </>}
    </>}
    {error && <p className="pc-error" role="alert">{error}</p>}
    <Drawer open={consentOpen} onClose={() => setConsentOpen(false)} title="Wiederholungen zählen" subtitle="Freiwillig · jederzeit widerrufbar"
      footer={<>
        <button type="button" className="ui-btn ui-btn-ghost" onClick={() => setConsentOpen(false)}>Abbrechen</button>
        <button type="button" className="ui-btn ui-btn-primary" disabled={!agreed || busy} onClick={() => void act({ action: "grant_consent", version: POSE_CONSENT_VERSION }).then(ok => { if (ok) setConsentOpen(false); })}>Einwilligen</button>
      </>}>
      <div className="pc-consent">
        <p>Wenn du einen Satz startest, wertet die Studiokamera an diesem Gerät deine <b>Körperhaltung</b> aus, also die Winkel von Knie oder Ellbogen. Daraus zählen wir Wiederholungen und geben dir Hinweise.</p>
        <ul>
          <li><b>Nur während deines Satzes</b> und nur in der Zone des gewählten Geräts. Der Satz endet, wenn du ihn beendest, nach 10 Minuten ohne Bewegung oder spätestens nach 45 Minuten.</li>
          <li><b>Nur Zahlen werden gespeichert:</b> Übung, Gerät, Anzahl Wiederholungen und Hinweise. Keine Bilder, keine Videos, keine Körperpunkte, keine Gesichtserkennung.</li>
          <li><b>Nur du siehst deine Sätze.</b> Das Studio sieht sie nicht.</li>
          <li><b>Apple Health und Health Connect nur auf Wunsch:</b> Hast du im Profil den Trainings-Export eingeschaltet, trägt die Gymora-App Übung, Wiederholungen und Zeit deiner Sätze mit dem Training ein. Die Hinweise bleiben bei Gymora.</li>
          <li><b>Widerruf jederzeit</b> hier in der App. Dein Verlauf wird dabei gelöscht.</li>
          <li>Steht eine andere Person in der Zone, kann sie mitgezählt werden. Die Hinweise sind keine medizinische oder trainingswissenschaftliche Beratung.</li>
        </ul>
        <label className="pc-check"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} /> Ich willige ein, dass meine Körperhaltung während von mir gestarteter Sätze wie beschrieben ausgewertet wird (Version {POSE_CONSENT_VERSION}).</label>
      </div>
    </Drawer>
  </section>;
}
