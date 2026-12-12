"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { demoLiveFloor, type LiveFloorData } from "@/lib/live-floor/demo";

/** Devices, cameras and studios from /api/live-floor; sample data while presenting. */
export function useLiveFloor({ presenting, manage = false, intervalMs = 0 }: { presenting: boolean; manage?: boolean; intervalMs?: number }) {
  const [data, setData] = useState<LiveFloorData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);
  // Each mode switch starts a new run: a late answer of the previous one (e.g. live data that
  // arrives after switching to the presentation) is dropped instead of overwriting the current data.
  const run = useRef({ alive: false });
  const fetchData = useCallback(async (current: { alive: boolean }) => {
    if (presenting) { setData(demoLiveFloor()); setError(null); setUpdated(new Date()); return; }
    try {
      const response = await fetch(manage ? "/api/live-floor?manage=1" : "/api/live-floor", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "live_floor_unavailable");
      if (!current.alive) return;
      setData({ devices: body.devices ?? [], cameras: body.cameras ?? [], gyms: body.gyms ?? [], manage: body.manage });
      setError(null); setUpdated(new Date());
    } catch (failure) {
      if (current.alive) setError(failure instanceof Error ? failure.message : "live_floor_unavailable");
    }
  }, [presenting, manage]);
  const load = useCallback(() => fetchData(run.current), [fetchData]);
  useEffect(() => {
    const current = { alive: true };
    run.current = current;
    void fetchData(current);
    const timer = intervalMs ? window.setInterval(() => void fetchData(current), intervalMs) : 0;
    return () => { current.alive = false; if (timer) window.clearInterval(timer); };
  }, [fetchData, intervalMs]);
  return { data, error, updated, reload: load };
}

/** Re-renders every `ms` so timers ("seit 12 Min.") keep counting between data refreshes. */
export function useNow(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), ms); return () => window.clearInterval(timer); }, [ms]);
  return now;
}
