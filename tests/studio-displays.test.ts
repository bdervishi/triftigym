import { describe, expect, it, vi } from "vitest";
import { withoutConnection, STALE_AFTER_MS } from "@/lib/live-floor/status";
import { fetchAll } from "@/lib/portal/fetch-all";

describe("Displays without a connection", () => {
  const devices = [{ id: "a", occupancy: "available" as const }, { id: "b", occupancy: "occupied" as const, occupied_since: "2026-12-23T10:00:00Z" }];
  it("keep the last state for a moment only, then claim nothing", () => {
    expect(withoutConnection(devices, 1000, 1000 + STALE_AFTER_MS - 1)).toBe(devices);
    expect(withoutConnection(devices, 1000, 1000 + STALE_AFTER_MS)).toEqual([{ id: "a", occupancy: "offline", occupied_since: null }, { id: "b", occupancy: "offline", occupied_since: null }]);
    expect(withoutConnection(devices, null, 0).map(device => device.occupancy)).toEqual(["offline", "offline"]);
  });
});

describe("Reading long lists", () => {
  // Like Supabase: never more than 1000 rows per request, without a hint that some are missing.
  const table = (total: number) => vi.fn(async (from: number, to: number) => ({ data: Array.from({ length: Math.max(0, Math.min(total, to + 1, from + 1000) - from) }, (_, index) => ({ id: from + index })), error: null }));
  it("fetches every row once", async () => {
    for (const total of [0, 1, 999, 1000, 1001, 2500]) {
      const { data } = await fetchAll(table(total), 20_000);
      expect(data.map(row => row.id)).toEqual(Array.from({ length: total }, (_, index) => index));
    }
  });
  it("stops at the limit and does not ask twice for short lists", async () => {
    expect((await fetchAll(table(5000), 1500)).data).toHaveLength(1500);
    const short = table(3); await fetchAll(short, 200);
    expect(short.mock.calls).toEqual([[0, 199]]);
  });
  it("reports an error instead of half a list", async () => {
    const page = vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 1000 }, () => ({})), error: null }).mockResolvedValueOnce({ data: null, error: { code: "57014" } });
    expect(await fetchAll(page, 5000)).toEqual({ data: [], error: { code: "57014" } });
  });
});
