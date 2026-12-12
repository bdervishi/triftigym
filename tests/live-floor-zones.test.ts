import { describe, expect, it } from "vitest";
import { deviceLight, formatSince, lightCounts, suggestedMaxMinutes } from "@/lib/live-floor/status";
import { centroid, insertMidpoint, isValidZone, polygonArea, rectPolygon, translateZone, workerConfig, type Point } from "@/lib/live-floor/zones";

const now = Date.parse("2026-03-02T18:00:00Z");
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();

describe("traffic light", () => {
  it("turns yellow once a device is used longer than its limit", () => {
    expect(deviceLight({ occupancy: "occupied", occupied_since: ago(14), max_minutes: 15 }, now)).toMatchObject({ light: "red", state: "busy", minutes: 14 });
    expect(deviceLight({ occupancy: "occupied", occupied_since: ago(15), max_minutes: 15 }, now)).toMatchObject({ light: "yellow", state: "overdue", label: "Sollte bald frei werden" });
    expect(deviceLight({ occupancy: "occupied", occupied_since: ago(90), max_minutes: null }, now).light).toBe("red");
    expect(deviceLight({ occupancy: "occupied", occupied_since: null, max_minutes: 5 }, now)).toMatchObject({ light: "red", minutes: null });
  });

  it("maps the other states", () => {
    expect(deviceLight({ occupancy: "available" }, now).light).toBe("green");
    expect(deviceLight({ occupancy: "clearing" }, now)).toMatchObject({ light: "yellow", label: "Wird gerade frei" });
    expect(deviceLight({ occupancy: "offline" }, now).light).toBe("grey");
    expect(lightCounts([{ occupancy: "available" }, { occupancy: "occupied", occupied_since: ago(40), max_minutes: 30 }, { occupancy: "offline" }], now)).toEqual({ green: 1, red: 0, yellow: 1, grey: 1 });
  });

  it("formats timers and suggests limits", () => {
    expect([formatSince(null), formatSince(0), formatSince(7), formatSince(60), formatSince(65)]).toEqual(["", "gerade eben", "seit 7 Min.", "seit 1 Std.", "seit 1 Std. 5 Min."]);
    expect([suggestedMaxMinutes("Cardio"), suggestedMaxMinutes("Kraft"), suggestedMaxMinutes("Dehnen")]).toEqual([30, 15, null]);
  });
});

describe("zones", () => {
  it("builds rectangles in any drag direction and rejects mis-clicks", () => {
    const rect = rectPolygon([0.6, 0.8], [0.2, 0.3]);
    expect(rect).toEqual([[0.2, 0.3], [0.6, 0.3], [0.6, 0.8], [0.2, 0.8]]);
    expect(polygonArea(rect)).toBeCloseTo(0.2);
    expect(centroid(rect)).toEqual([expect.closeTo(0.4), expect.closeTo(0.55)]);
    expect(isValidZone(rectPolygon([0.5, 0.5], [0.51, 0.51]))).toBe(false);
    expect(isValidZone([[0, 0], [1, 1]] as Point[])).toBe(false);
  });

  it("moves zones without leaving the image and refines edges", () => {
    const rect = rectPolygon([0.1, 0.1], [0.3, 0.3]);
    expect(translateZone(rect, -0.5, 0.2)).toEqual([[0, 0.3], [0.2, 0.3], [0.2, 0.5], [0, 0.5]]);
    expect(insertMidpoint(rect, 3)).toHaveLength(5);
    expect(insertMidpoint(rect, 3)[4]).toEqual([0.1, 0.2]);
  });

  it("writes the worker config only with valid zones of that camera", () => {
    const zone = rectPolygon([0.1, 0.1], [0.4, 0.6]);
    const config = workerConfig("cam-1", [
      { id: "d1", name: "Laufband", camera_id: "cam-1", zone_polygon: zone },
      { id: "d2", name: "Ohne Zone", camera_id: "cam-1", zone_polygon: [] },
      { id: "d3", name: "Andere Kamera", camera: { id: "cam-2" }, zone_polygon: zone },
    ]);
    expect(config).toEqual({ camera_id: "cam-1", devices: [{ device_id: "d1", name: "Laufband", polygon: zone }] });
  });
});
