"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, RefreshCw } from "lucide-react";

type Issued = { reviewer: true; code: string; validUntil: string; refreshAfterSeconds: number; gymName: string; locationName: string | null };
export const USE_CODE_EVENT = "gymora:use-checkin-code";

/** Only for review accounts (Google Play, App Store): the current code of the test gym, renewed every minute. */
export function ReviewCodeCard() {
  const [issued, setIssued] = useState<Issued | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let timer: number | undefined; let active = true;
    const cycle = async () => {
      let next = 60;
      try {
        const response = await fetch("/api/review/checkin-code", { method: "POST", cache: "no-store" });
        const body = await response.json().catch(() => ({}));
        if (!active) return;
        if (body.reviewer === false) return; // ordinary member: nothing to show, no further requests
        if (!response.ok) { setError(body.error === "test_gym_missing" ? "Das Test-Gym fehlt. Bitte Gymora informieren." : "Der Code konnte nicht geladen werden. Neuer Versuch in Kürze."); next = 15; }
        else { setIssued(body as Issued); setError(""); next = (body as Issued).refreshAfterSeconds; }
      } catch { next = 15; }
      if (active) timer = window.setTimeout(cycle, next * 1000);
    };
    void cycle();
    return () => { active = false; window.clearTimeout(timer); };
  }, []);
  useEffect(() => { if (!issued) return; const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, [issued]);

  if (!issued && !error) return null;
  const secondsLeft = issued ? Math.max(0, Math.round((Date.parse(issued.validUntil) - now) / 1000)) : 0;
  return <section className="review-code" aria-label="Prüfer-Zugang">
    <p className="review-code-head"><BadgeCheck size={16} aria-hidden="true" /> Prüfer-Zugang · {issued?.gymName ?? "Test-Gym"}</p>
    {issued && <>
      <p className="review-code-value" aria-live="polite">{issued.code}</p>
      <p className="review-code-note">Das ist der aktuelle Code am Empfang des Test-Gyms. Tippe ihn unten ein oder setze ihn ein, dann «Einchecken». Zum Beenden gleich vorgehen. <span className="review-code-timer"><RefreshCw size={11} aria-hidden="true" /> neuer Code in {Math.min(secondsLeft, issued.refreshAfterSeconds)} s</span></p>
      <button type="button" className="ui-btn ui-btn-ghost" onClick={() => window.dispatchEvent(new CustomEvent(USE_CODE_EVENT, { detail: issued.code }))}>Code einsetzen</button>
    </>}
    {error && <p className="pc-error" role="alert">{error}</p>}
  </section>;
}
