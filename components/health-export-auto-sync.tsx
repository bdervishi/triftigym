"use client";

import { useEffect } from "react";
import { hasNativeHealth } from "@/lib/native/gymora-health";
import { TRAINING_FINISHED_EVENT, runHealthSync } from "@/lib/native/run-health-sync";

const FOREGROUND_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Inside the Gymora app only: exports new trainings when the app opens, when it comes back to the
 * foreground (at most every 15 minutes) and right after a checkout. Renders nothing.
 * Only while the app is open: Apple Health may drop workouts saved on a locked device.
 */
export function HealthExportAutoSync() {
  useEffect(() => {
    if (!hasNativeHealth()) return;
    let account: string | null = null;
    let last = 0;
    let stopped = false;
    const run = async (force: boolean) => {
      if (stopped || (!force && Date.now() - last < FOREGROUND_INTERVAL_MS)) return;
      last = Date.now();
      try {
        if (!account) {
          const response = await fetch("/api/health-export", { cache: "no-store" });
          const body = await response.json().catch(() => ({}));
          if (!response.ok || !body.consent || !body.account) return;
          account = String(body.account);
        }
        await runHealthSync(account);
      } catch { /* next trigger tries again */ }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void run(false); };
    const onFinished = () => { void run(true); };
    void run(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(TRAINING_FINISHED_EVENT, onFinished);
    return () => { stopped = true; document.removeEventListener("visibilitychange", onVisible); window.removeEventListener(TRAINING_FINISHED_EVENT, onFinished); };
  }, []);
  return null;
}
