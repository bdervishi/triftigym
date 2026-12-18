import { describe, expect, it, vi } from "vitest";
import { cursorKey, syncTrainings, type Page } from "@/lib/health-export-sync";
import type { HealthExportTraining } from "@/lib/health-export";
import type { SaveResult } from "@/lib/native/gymora-health";

const training = (id: string, end: string): HealthExportTraining => ({
  id, external_id: `gymora-checkin-${id}`, activity: "gym_training", title: "Training bei Studio Nord",
  start: new Date(Date.parse(end) - 3600_000).toISOString(), end, duration_minutes: 60, gym: { name: "Studio Nord", city: "Zürich" }, sets: [],
});
const t1 = training("t1", "2026-12-10T18:00:00.000Z");
const t2 = training("t2", "2026-12-12T07:00:00.000Z");
const t3 = training("t3", "2026-12-12T07:00:00.000Z"); // ends at the same moment as t2
const t4 = training("t4", "2026-12-15T19:00:00.000Z");

/** A fake server with an inclusive `since`, like the real database function. */
function server(all: HealthExportTraining[], limit = 2, allowed = true) {
  return vi.fn(async (since: string | null): Promise<Page | null> => {
    if (!allowed) return null;
    const rows = all.filter(row => !since || row.end >= since).slice(0, limit);
    return { trainings: rows, next_since: rows.length === limit ? rows[rows.length - 1].end : null };
  });
}
/** A fake health app that keeps what it wrote and can fail on one id. */
function device(failOn?: string) {
  const written = new Set<string>();
  const save = vi.fn(async (trainings: HealthExportTraining[]): Promise<SaveResult> => {
    const saved: string[] = [];
    for (const item of trainings) {
      if (item.id === failOn) return { saved, skipped: [], failed: [{ id: item.id, code: "not_saved" }] };
      written.add(item.id); saved.push(item.id);
    }
    return { saved, skipped: [], failed: [] };
  });
  return { save, written };
}
function memory(start: string | null = null) {
  let value = start;
  return { getCursor: () => value, setCursor: (next: string) => { value = next; }, read: () => value };
}

describe("training export sync", () => {
  it("writes every training once across pages, also two that end at the same moment", async () => {
    const fetchPage = server([t1, t2, t3, t4], 3);
    const { save, written } = device();
    const cursor = memory();
    const outcome = await syncTrainings({ fetchPage, save, ...cursor });
    expect(outcome).toEqual({ status: "done", written: 4 });
    expect([...written].sort()).toEqual(["t1", "t2", "t3", "t4"]);
    expect(cursor.read()).toBe(t4.end);
    // A second run finds nothing new.
    expect(await syncTrainings({ fetchPage, save, ...cursor })).toEqual({ status: "done", written: 0 });
  });

  it("stops at a training the health app did not save and keeps the cursor before it", async () => {
    const { save, written } = device("t3");
    const cursor = memory();
    const outcome = await syncTrainings({ fetchPage: server([t1, t2, t3, t4], 10), save, ...cursor });
    expect(outcome).toEqual({ status: "failed", written: 2, failedId: "t3", code: "not_saved" });
    expect(written.has("t4")).toBe(false);
    // t2 and t3 end at the same moment and `since` is inclusive, so t3 is fetched again next time.
    expect(cursor.read()).toBe(t2.end);
  });

  it("leaves the cursor alone when the first training fails", async () => {
    const cursor = memory();
    const outcome = await syncTrainings({ fetchPage: server([t1, t2]), save: device("t1").save, ...cursor });
    expect(outcome.status).toBe("failed");
    expect(cursor.read()).toBeNull();
  });

  it("moves past trainings the device rejects as malformed", async () => {
    const cursor = memory();
    const save = vi.fn(async (): Promise<SaveResult> => ({ saved: ["t2"], skipped: ["t1"], failed: [] }));
    expect(await syncTrainings({ fetchPage: server([t1, t2], 10), save, ...cursor })).toEqual({ status: "done", written: 2 });
    expect(cursor.read()).toBe(t2.end);
  });

  it("does nothing without consent and keeps cursors apart per account", async () => {
    const { save } = device();
    expect(await syncTrainings({ fetchPage: server([t1], 2, false), save, ...memory() })).toEqual({ status: "consent_required", written: 0 });
    expect(save).not.toHaveBeenCalled();
    expect(cursorKey("a")).not.toBe(cursorKey("b"));
  });

  it("ends when a full page does not move the cursor", async () => {
    const same = [training("s1", t2.end), training("s2", t2.end)];
    const fetchPage = server(same, 2);
    const outcome = await syncTrainings({ fetchPage, save: device().save, ...memory() });
    expect(outcome.status).toBe("done");
    expect(fetchPage.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
