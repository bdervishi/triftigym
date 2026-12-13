"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { demoCameraData, ERROR_TEXT, type CameraData } from "@/lib/camera/orders";

/** Catalogue and orders from /api/camera-orders; sample data while presenting. */
export function useCameraData(presenting: boolean) {
  const [data, setData] = useState<CameraData | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A late answer of a previous run (e.g. live data after switching to the presentation) is dropped.
  const run = useRef({ alive: false });
  const fetchData = useCallback(async (current: { alive: boolean }) => {
    if (presenting) { setData(demoCameraData()); setError(null); return; }
    try {
      const response = await fetch("/api/camera-orders", { cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || "camera_orders_unavailable");
      if (!current.alive) return;
      setData(body.available === false ? { available: false, admin: false, packages: [], models: [], orders: [], events: [], gyms: [] } : body);
      setError(null);
    } catch (failure) {
      if (current.alive) setError(failure instanceof Error ? failure.message : "camera_orders_unavailable");
    }
  }, [presenting]);
  useEffect(() => {
    const current = { alive: true };
    run.current = current;
    void fetchData(current);
    return () => { current.alive = false; };
  }, [fetchData]);
  const reload = useCallback(() => fetchData(run.current), [fetchData]);
  return { data, error, reload };
}

/** POST an action; throws a German message on failure. */
export async function sendCameraAction(body: Record<string, unknown>) {
  const response = await fetch("/api/camera-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(ERROR_TEXT[result.error] ?? "Speichern fehlgeschlagen. Bitte erneut versuchen.");
  return result;
}
