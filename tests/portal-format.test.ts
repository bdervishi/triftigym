import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dailySeries, formatDate, formatDuration, formatMoney, initials, readPath, shortId } from "@/lib/portal/format";
import { auditLabel, statusInfo, statusOrder } from "@/lib/portal/status";

describe("portal formatting", () => {
  it("keeps plain calendar dates on their day", () => {
    expect(formatDate("2026-12-01")).toBe("01.12.2026");
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not a date")).toBe("—");
  });

  it("formats durations and money for people, not machines", () => {
    expect(formatDuration(45)).toBe("45 Min.");
    expect(formatDuration(65)).toBe("1 Std. 5 Min.");
    expect(formatDuration(120)).toBe("2 Std.");
    expect(formatMoney(5)).toMatch(/CHF\s?5/);
    expect(formatMoney("12.5", "chf")).toMatch(/12\.50/);
    expect(formatMoney(undefined)).toBe("—");
  });

  it("never shows a raw UUID or empty initials", () => {
    expect(shortId("3f2a9c1e-0000-4000-8000-000000000000")).toBe("#3F2A9C");
    expect(initials("Lena Maria Keller")).toBe("LK");
    expect(initials("")).toBe("?");
  });

  it("reads embedded PostgREST rows as object or one-element array", () => {
    expect(readPath({ gyms: { name: "Urban Athletics" } }, "gyms.name")).toBe("Urban Athletics");
    expect(readPath({ gyms: [{ name: "Pulse Lab" }] }, "gyms.name")).toBe("Pulse Lab");
    expect(readPath({ gyms: null }, "gyms.name")).toBeUndefined();
  });

  it("buckets timestamps per day, oldest first", () => {
    const now = new Date(2026, 11, 12, 15, 0);
    const series = dailySeries([new Date(2026, 11, 12, 9).toISOString(), new Date(2026, 11, 11, 20).toISOString(), new Date(2026, 11, 12, 1).toISOString(), "2020-01-01T00:00:00Z"], 3, now);
    expect(series.map(item => item.value)).toEqual([0, 1, 2]);
  });
});

describe("portal status vocabulary", () => {
  it("translates known states and keeps unknown ones readable", () => {
    expect(statusInfo("membership", "active")).toMatchObject({ tone: "good" });
    expect(statusInfo("membership", "something_new")).toEqual({ label: "something new", tone: "neutral" });
    expect(statusOrder("application").length).toBeGreaterThan(2);
    expect(auditLabel("plan.updated")).toBe("Tarif geändert");
  });

  it("knows exactly the partner application states the database allows", () => {
    // The check constraint in 0003 is the source of truth; a mismatch hid new applications from the dashboard.
    const sql = readFileSync(join(process.cwd(), "supabase/migrations/0003_partner_applications_and_permissions.sql"), "utf8");
    const allowed = /status text not null default 'new' check \(status in \(([^)]*)\)\)/.exec(sql)?.[1].match(/'([a-z_]+)'/g)?.map(v => v.slice(1, -1));
    expect(allowed).toEqual(["new", "reviewing", "accepted", "rejected"]);
    expect(statusOrder("application")).toEqual(allowed);
    expect(statusInfo("application", "new").label).toBe("Eingegangen");
  });
});
