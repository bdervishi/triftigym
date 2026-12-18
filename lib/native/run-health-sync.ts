import { cursorKey, syncTrainings, type Page, type SyncOutcome } from "@/lib/health-export-sync";
import { GymoraHealth, hasNativeHealth } from "@/lib/native/gymora-health";

// Runs the training export inside the Gymora app. One run at a time; a second call joins the running one.
let running: Promise<SyncOutcome | null> | null = null;

async function fetchPage(since: string | null): Promise<Page | null> {
  const query = new URLSearchParams({ limit: "100", ...(since ? { since } : {}) });
  const response = await fetch(`/api/health-export/trainings?${query}`, { cache: "no-store" });
  if (response.status === 403) return null;
  if (!response.ok) throw new Error(`trainings ${response.status}`);
  return response.json();
}

function storage(account: string) {
  const key = cursorKey(account);
  return {
    getCursor: () => { try { return localStorage.getItem(key); } catch { return null; } },
    setCursor: (value: string) => { try { localStorage.setItem(key, value); } catch { /* next run starts earlier; ids prevent doubles */ } },
  };
}

/** Writes new completed trainings into the device's health app. Null when there is nothing to do here. */
export function runHealthSync(account: string): Promise<SyncOutcome | null> {
  if (!hasNativeHealth()) return Promise.resolve(null);
  running ??= (async () => {
    try {
      if ((await GymoraHealth.authorizationStatus()).status !== "authorized") return null;
      return await syncTrainings({ fetchPage, save: trainings => GymoraHealth.saveTrainings({ trainings }), ...storage(account) });
    } finally { running = null; }
  })();
  return running;
}

/** Fired by the web app after a training ended, so the app exports it right away. */
export const TRAINING_FINISHED_EVENT = "gymora:training-finished";
