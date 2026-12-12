import { describe, expect, it } from "vitest";
import { categoryLoad, demoUsageReport, forecastHint, formatShare, heatmapHours, peakAndQuiet, share, totals, usageInsights, type UsageDevice } from "@/lib/portal/usage";

const device = (name: string, category: string, occupied: number, observed: number, sessions = 1): UsageDevice => ({
  device_id: name, name, category, gym_id: "g", gym_name: "Gym", gym_city: null, camera_name: null, status: "available",
  occupied_minutes: occupied, observed_minutes: observed, sessions, longest_minutes: 0,
});

describe("device usage", () => {
  it("measures the share of observed time, never of the whole day", () => {
    expect(share({ occupied_minutes: 30, observed_minutes: 120 })).toBe(0.25);
    expect(share({ occupied_minutes: 0, observed_minutes: 0 })).toBeNull();
    expect(share({ occupied_minutes: 5, observed_minutes: 10 }, 30)).toBeNull();
    expect(formatShare(0.256)).toBe("26 %");
    expect(formatShare(null)).toBe("—");
  });

  it("finds peak and quiet hours only where the camera watched long enough", () => {
    const { peak, quiet } = peakAndQuiet([
      { dow: 1, hour: 18, occupied_minutes: 270, observed_minutes: 300 },
      { dow: 2, hour: 14, occupied_minutes: 30, observed_minutes: 300 },
      { dow: 3, hour: 9, occupied_minutes: 10, observed_minutes: 10 },
    ]);
    expect(peak).toMatchObject({ dow: 1, hour: 18 });
    expect(quiet).toMatchObject({ dow: 2, hour: 14 });
    expect(peakAndQuiet([]).peak).toBeNull();
  });

  it("groups categories and adds up totals", () => {
    const devices = [device("A", "Cardio", 60, 120, 3), device("B", "Cardio", 0, 120), device("C", "Kraft", 90, 100, 2)];
    expect(categoryLoad(devices).map(item => item.category)).toEqual(["Kraft", "Cardio"]);
    expect(categoryLoad(devices)[1]).toMatchObject({ devices: 2, load: 0.25 });
    expect(totals(devices)).toEqual({ occupied_minutes: 150, observed_minutes: 340, sessions: 6 });
  });

  it("shows at least 6 to 22 Uhr in the heatmap and extends to observed hours", () => {
    expect(heatmapHours([])).toEqual(Array.from({ length: 17 }, (_, index) => index + 6));
    expect(heatmapHours([{ dow: 1, hour: 5, occupied_minutes: 0, observed_minutes: 30 }])[0]).toBe(5);
  });

  it("tells members whether a device is usually free now", () => {
    const hours = [{ hour: 9, load: 0.1 }, { hour: 17, load: 0.8 }, { hour: 18, load: 0.7 }, { hour: 20, load: 0.3 }];
    expect(forecastHint(hours, 9)).toBe("Um diese Zeit meist frei");
    expect(forecastHint(hours, 17)).toBe("Um diese Zeit oft belegt · ruhiger ab 20 Uhr");
    expect(forecastHint(hours, 12)).toBeNull();
    expect(forecastHint(undefined, 9)).toBeNull();
  });

  it("builds a consistent sample report for the presentation", () => {
    const report = demoUsageReport(7, new Date(2026, 11, 12, 20, 0));
    expect(report.daily).toHaveLength(7);
    expect(report.devices.length).toBeGreaterThan(4);
    for (const item of report.devices) expect(item.occupied_minutes).toBeLessThanOrEqual(item.observed_minutes);
    expect(peakAndQuiet(report.heatmap).peak?.hour).toBeGreaterThanOrEqual(17);
    expect(demoUsageReport(7, new Date(2026, 11, 12, 20, 0), "demo-device-1").devices).toHaveLength(1);
  });
});

describe("usage insights", () => {
  const base = { gym_id: "g", gym_name: "G", gym_city: null, camera_name: null, status: "available" as const, sessions: 10, longest_minutes: 30 };
  const device = (id: string, category: string, occupied: number, peak: number | null) =>
    ({ ...base, device_id: id, name: id, category, occupied_minutes: occupied, observed_minutes: 1000, peak_load: peak, peak_dow: 1, peak_hour: 18 });

  it("points to a free alternative, else suggests another device", () => {
    const [withSpare] = usageInsights([device("Bank 1", "Kraft", 600, 0.95), device("Bank 2", "Kraft", 200, 0.5)]);
    expect(withSpare).toMatchObject({ tone: "warn", title: "Engpass: Bank 1", devices: ["Bank 1"] });
    expect(withSpare.text).toContain("Mo 18–19 Uhr zu 95 % belegt");
    expect(withSpare.text).toContain("Bank 2");
    const [noSpare] = usageInsights([device("Laufband 1", "Cardio", 700, 0.9), device("Laufband 2", "Cardio", 650, 0.88)]);
    expect(noSpare.title).toBe("Engpass bei Cardio: 2 Geräte");
    expect(noSpare.text).toContain("zusätzliches Cardio-Gerät prüfen");
  });

  it("flags rarely used devices and stays quiet without peaks", () => {
    expect(usageInsights([device("Stepper", "Cardio", 50, 0.3)])).toEqual([expect.objectContaining({ tone: "info", title: "Selten genutzt: Stepper" })]);
    expect(usageInsights([device("Rad", "Cardio", 400, null), { ...device("Neu", "Cardio", 0, null), observed_minutes: 100 }])).toEqual([]);
  });
});
