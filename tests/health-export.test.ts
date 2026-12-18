import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
import { GET as statusGet, POST as consentPost } from "@/app/api/health-export/route";
import { GET as trainingsGet } from "@/app/api/health-export/trainings/route";
import { HEALTH_EXPORT_CONSENT_VERSION, nextSince, toHealthExportTraining } from "@/lib/health-export";

const consent = (body: unknown, origin = "https://gymora.example") => consentPost(new Request("https://gymora.example/api/health-export", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const trainings = (query = "") => trainingsGet(new Request(`https://gymora.example/api/health-export/trainings${query}`));
const row = (id: string, start: string, end: string, minutes: number | null = 60) => ({ id, checked_in_at: start, checked_out_at: end, duration_minutes: minutes, gym_name: "Studio Nord", gym_city: "Zürich" });

beforeEach(() => db.reset());

describe("health export consent", () => {
  it("needs a session, the same origin and the current consent text", async () => {
    expect((await consent({ action: "grant_consent", version: HEALTH_EXPORT_CONSENT_VERSION }, "https://evil.example")).status).toBe(403);
    expect((await consent({ action: "grant_consent", version: "2020-01" })).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
    expect((await consent({ action: "grant_consent", version: HEALTH_EXPORT_CONSENT_VERSION })).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("grant_health_export_consent", { p_version: HEALTH_EXPORT_CONSENT_VERSION });
    await consent({ action: "revoke_consent" });
    expect(db.rpc).toHaveBeenLastCalledWith("revoke_health_export_consent");
    db.user = null;
    expect((await consent({ action: "revoke_consent" })).status).toBe(401);
    expect((await statusGet()).status).toBe(401);
  });

  it("reports the consent only in the current version and a missing migration", async () => {
    db.tables.health_export_consents = { data: { version: HEALTH_EXPORT_CONSENT_VERSION, granted_at: "2026-12-18T08:00:00Z" }, error: null };
    expect(await (await statusGet()).json()).toEqual({ available: true, consent: { version: HEALTH_EXPORT_CONSENT_VERSION, granted_at: "2026-12-18T08:00:00Z" }, account: "user-1" });
    db.tables.health_export_consents = { data: { version: "2020-01", granted_at: "2020-01-01T08:00:00Z" }, error: null };
    expect((await (await statusGet()).json()).consent).toBeNull();
    db.tables.health_export_consents = { data: null, error: { code: "PGRST205", message: "missing" } };
    expect(await (await statusGet()).json()).toEqual({ available: false });
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "missing" } });
    expect((await consent({ action: "revoke_consent" })).status).toBe(503);
  });
});

describe("health export trainings", () => {
  it("needs a session and a valid query", async () => {
    expect((await trainings("?since=gestern")).status).toBe(400);
    expect((await trainings("?limit=0")).status).toBe(400);
    expect((await trainings("?limit=201")).status).toBe(400);
    expect(db.rpc).not.toHaveBeenCalled();
    db.user = null;
    expect((await trainings()).status).toBe(401);
  });

  it("refuses without consent", async () => {
    db.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "consent_required" } });
    const response = await trainings();
    expect([response.status, (await response.json()).error]).toEqual([403, "consent_required"]);
  });

  it("returns trainings in the export format and the next page start", async () => {
    db.rpc.mockResolvedValueOnce({ data: [row("a1", "2026-12-17T17:00:00Z", "2026-12-17T18:05:00Z", 65), row("a2", "2026-12-18T06:30:00+00:00", "2026-12-18T07:20:00+00:00", 50)], error: null });
    const response = await trainings("?since=2026-12-01T00:00:00Z&limit=2");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(db.rpc).toHaveBeenCalledWith("health_export_trainings", { p_since: "2026-12-01T00:00:00Z", p_limit: 2 });
    const body = await response.json();
    expect(body.format).toBe(1);
    expect(body.trainings[0]).toEqual({
      id: "a1", external_id: "gymora-checkin-a1", activity: "gym_training", title: "Training bei Studio Nord",
      start: "2026-12-17T17:00:00.000Z", end: "2026-12-17T18:05:00.000Z", duration_minutes: 65, gym: { name: "Studio Nord", city: "Zürich" },
    });
    expect(body.next_since).toBe("2026-12-18T07:20:00.000Z");
    db.rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await (await trainings()).json()).toEqual({ format: 1, trainings: [], next_since: null });
    expect(db.rpc).toHaveBeenLastCalledWith("health_export_trainings", { p_since: null, p_limit: 100 });
  });

  it("carries no health values the gym does not measure", () => {
    const training = toHealthExportTraining(row("b1", "2026-12-18T06:00:00Z", "2026-12-18T06:45:30Z", null));
    expect(training.duration_minutes).toBe(45);
    expect(Object.keys(training).sort()).toEqual(["activity", "duration_minutes", "end", "external_id", "gym", "id", "start", "title"]);
    expect(nextSince([training], 2)).toBeNull();
    expect(nextSince([training], 1)).toBe(training.end);
  });
});
