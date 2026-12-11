"use client";

import { Check, LoaderCircle, QrCode, ScanLine, X } from "lucide-react";
import { useState } from "react";
import { usePresentation } from "@/components/portal-content";

type Props = { onSuccess?: (result: { amount: number; gym: string; checkedInAt: string }) => void };

export function CheckinButton({ onSuccess }: Props) {
  const presentation = usePresentation();
  const [state, setState] = useState<"closed" | "scan" | "success" | "error">("closed");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState({ amount: 5, gym: "Urban Athletics", checkedInAt: new Date().toISOString() });

  async function validateDemoCheckin() {
    if (presentation) return;
    setLoading(true);
    try {
      const response = await fetch("/api/checkins", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ qrToken: "demo-urban-athletics-rotating-token", idempotencyKey: crypto.randomUUID() }) });
      if (!response.ok) throw new Error("Check-in could not be validated");
      const data = await response.json();
      setResult({ amount: data.reward.amount, gym: data.gym.name, checkedInAt: data.checkin.checkedInAt });
      setState("success");
      onSuccess?.({ amount: data.reward.amount, gym: data.gym.name, checkedInAt: data.checkin.checkedInAt });
    } catch { setState("error"); } finally { setLoading(false); }
  }

  if (presentation) return <section className="portal-empty"><h3>Training mit QR-Code starten</h3><p>In dieser Vorführung ist kein echter Check-in möglich. Es werden keine Rewards gebucht. Ein scannbarer Gym-Code und die vollständige QR-Oberfläche sind noch in Arbeit.</p><p>Im Livebetrieb prüft der Server die im Tarif hinterlegte Mindestaufenthaltsdauer beim Checkout.</p></section>;
  return <>
    <button className="checkin-primary" onClick={() => setState("scan")}><QrCode /> Check in</button>
    {state !== "closed" && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Gym check-in">
      <div className={`checkin-modal ${state === "success" ? "success-modal" : ""}`}>
        {state === "scan" && <><div className="modal-handle" /><header><h2>Check in</h2><button className="close-button" onClick={() => setState("closed")} aria-label="Close"><X /></button></header><div className="scanner"><div className="scan-grid" /><p>Point your camera at the gym&apos;s QR code</p></div><button className="button button-dark" style={{ width: "100%" }} onClick={validateDemoCheckin} disabled={loading}>{loading ? <><LoaderCircle className="spin" /> Validating securely…</> : <><ScanLine /> Scan demo gym QR</>}</button></>}
        {state === "success" && <><div className="success-icon"><Check /></div><h2>Check-in successful</h2><p>{result.gym}<br />You&apos;re checked in. Train hard.</p><div className="success-reward">TODAY&apos;S REWARD<strong>+ CHF {result.amount}</strong></div><button className="button button-dark" style={{ width: "100%", marginTop: 19 }} onClick={() => setState("closed")}>Done</button></>}
        {state === "error" && <><div className="success-icon" style={{ color: "#c44", background: "#ffe1dd" }}><X /></div><h2>We couldn&apos;t check you in</h2><p>Please try scanning the gym&apos;s QR code again. No reward has been issued.</p><button className="button button-dark" style={{ width: "100%" }} onClick={() => setState("scan")}>Try again</button></>}
      </div>
    </div>}
  </>;
}
