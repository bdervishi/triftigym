"use client";

import { useEffect } from "react";

/** Keeps the screen on while a display is showing. Browsers release it when the tab is hidden, so it is taken again. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let alive = true;
    let lock: WakeLockSentinel | null = null;
    const take = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (alive) lock = next; else void next.release();
      } catch { /* refused, e.g. in battery saving mode */ }
    };
    void take();
    document.addEventListener("visibilitychange", take);
    return () => { alive = false; document.removeEventListener("visibilitychange", take); void lock?.release().catch(() => undefined); };
  }, [active]);
}
