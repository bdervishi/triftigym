import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockClient } from "./helpers/supabase-mock";

const pendingAfter = vi.hoisted(() => [] as Array<() => Promise<void> | void>);
vi.mock("next/server", async original => ({ ...(await original<typeof import("next/server")>()), after: (task: () => Promise<void> | void) => { pendingAfter.push(task); } }));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", async () => { const { mockClient: client } = await import("./helpers/supabase-mock"); return { createAdminSupabaseClient: () => client() }; });

import { GET as statusGet, POST as stravaPost } from "@/app/api/strava/route";
import { GET as callbackGet } from "@/app/api/strava/callback/route";
import { GET as webhookGet, POST as webhookPost } from "@/app/api/strava/webhook/route";
import { POST as cronPost } from "@/app/api/cron/strava-sync/route";
import { localDateTime, toStravaActivity, type StravaPendingRow } from "@/lib/strava/activity";
import { STRAVA_CONSENT_VERSION, stravaConfig, type StravaConfig } from "@/lib/strava/config";
import { decryptTokens, encryptTokens, signState, verifyState } from "@/lib/strava/crypto";
import { syncStravaUser } from "@/lib/strava/sync";

const KEY = Buffer.alloc(32, 7);
const ENV = { STRAVA_CLIENT_ID: "4711", STRAVA_CLIENT_SECRET: "client-secret-value", STRAVA_TOKEN_KEY: KEY.toString("base64"), STRAVA_WEBHOOK_VERIFY_TOKEN: "verify-token-123456", NEXT_PUBLIC_APP_URL: "https://gymora.example", CRON_SECRET: "cron-secret-1234567890" };
const config = () => stravaConfig() as StravaConfig;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const post = (body: unknown, origin = "https://gymora.example") => stravaPost(new Request("https://gymora.example/api/strava", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
const row = (id: string, sets: StravaPendingRow["sets"] = []): StravaPendingRow => ({ id, checked_in_at: "2026-12-10T17:00:00Z", checked_out_at: "2026-12-10T18:05:00Z", gym_name: "Studio Nord", gym_city: "Zürich", sets });
const connection = (overrides: Record<string, unknown> = {}) => ({
  user_id: "user-1", athlete_id: 4242, only_me: false, consent_version: STRAVA_CONSENT_VERSION,
  token_ciphertext: encryptTokens({ access_token: "access-1", refresh_token: "refresh-1" }, KEY),
  expires_at: new Date(Date.now() + 5 * 3600_000).toISOString(), ...overrides,
});
/** rpc mock by function name. */
function rpcs(handlers: Record<string, (args: Record<string, unknown>) => unknown>) {
  db.rpc.mockImplementation(async (...args: unknown[]) => {
    const [name, params] = args as [string, Record<string, unknown>];
    return { data: handlers[name] ? handlers[name](params ?? {}) : null, error: null };
  });
}

beforeEach(() => { db.reset(); pendingAfter.length = 0; for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("strava crypto", () => {
  it("encrypts tokens so only the same key reads them and changes are noticed", () => {
    const text = encryptTokens({ access_token: "a", refresh_token: "r" }, KEY);
    expect(text).not.toContain("refresh");
    expect(decryptTokens(text, KEY)).toEqual({ access_token: "a", refresh_token: "r" });
    expect(decryptTokens(text, Buffer.alloc(32, 8))).toBeNull();
    const parts = text.split(".");
    parts[3] = Buffer.from("x".repeat(20)).toString("base64url");
    expect(decryptTokens(parts.join("."), KEY)).toBeNull();
    expect(decryptTokens("plain", KEY)).toBeNull();
  });

  it("signs the OAuth state for ten minutes", () => {
    const now = Date.parse("2026-12-18T10:00:00Z");
    const state = signState({ user: "user-1", consent: STRAVA_CONSENT_VERSION, onlyMe: true }, "secret", now);
    expect(verifyState(state, "secret", now + 9 * 60_000)).toMatchObject({ user: "user-1", consent: STRAVA_CONSENT_VERSION, onlyMe: true });
    expect(verifyState(state, "secret", now + 11 * 60_000)).toBeNull();
    expect(verifyState(state, "other", now)).toBeNull();
    const [payload, signature] = state.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), user: "user-2" })).toString("base64url");
    expect(verifyState(`${forged}.${signature}`, "secret", now)).toBeNull();
  });

  it("stays off without complete settings", () => {
    vi.stubEnv("STRAVA_TOKEN_KEY", Buffer.alloc(16).toString("base64"));
    expect(stravaConfig()).toBeNull();
    vi.stubEnv("STRAVA_TOKEN_KEY", KEY.toString("base64"));
    vi.stubEnv("STRAVA_CLIENT_ID", "abc");
    expect(stravaConfig()).toBeNull();
  });
});

describe("strava activity", () => {
  it("writes local Zurich time in winter and summer", () => {
    expect(localDateTime("2026-12-10T17:00:00Z")).toBe("2026-12-10T18:00:00");
    expect(localDateTime("2026-07-10T17:00:00Z")).toBe("2026-07-10T19:00:00");
  });

  it("builds a weight training with place and camera coach sets, without health values", () => {
    const activity = toStravaActivity(row("a1", [
      { exercise: "squat", reps: 10, started_at: "2026-12-10T17:05:00Z", ended_at: "2026-12-10T17:09:00Z" },
      { exercise: "biceps_curl", reps: 12, started_at: "2026-12-10T17:20:00Z", ended_at: "2026-12-10T17:23:00Z" },
    ]), false);
    expect(activity).toEqual({
      name: "Training bei Studio Nord", sport_type: "WeightTraining", start_date_local: "2026-12-10T18:00:00", elapsed_time: "3900",
      description: "Studio Nord, Zürich\nKamera-Coach: Kniebeuge 10 Wdh., Bizepscurl 12 Wdh.\nEingetragen von Gymora", trainer: "1",
    });
    expect(toStravaActivity(row("a2"), true)).toMatchObject({ visibility: "only_me", description: "Studio Nord, Zürich\nEingetragen von Gymora" });
  });
});

describe("strava member endpoint", () => {
  it("needs a session and stays hidden while Strava is not set up", async () => {
    db.user = null;
    expect((await statusGet()).status).toBe(401);
    db.user = { id: "user-1" };
    vi.stubEnv("STRAVA_CLIENT_SECRET", "");
    expect(await (await statusGet()).json()).toEqual({ available: false });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("reports the own connection without tokens", async () => {
    db.rpc.mockResolvedValueOnce({ data: [{ connected: true, athlete_id: 4242, only_me: false, consent_version: STRAVA_CONSENT_VERSION, connected_at: "2026-12-18T09:00:00Z", last_sync_at: null, last_error: null, exported: 3 }], error: null });
    const body = await (await statusGet()).json();
    expect(db.rpc).toHaveBeenCalledWith("strava_connection_status");
    expect(body).toEqual({ available: true, connection: { athlete_id: 4242, only_me: false, connected_at: "2026-12-18T09:00:00Z", last_sync_at: null, last_error: null, exported: 3, consent_current: true } });
    db.rpc.mockResolvedValueOnce({ data: [], error: null });
    expect((await (await statusGet()).json()).connection).toBeNull();
  });

  it("starts the connection only with the same origin and the current consent", async () => {
    expect((await post({ action: "connect", version: STRAVA_CONSENT_VERSION }, "https://evil.example")).status).toBe(403);
    expect((await post({ action: "connect", version: "2020-01" })).status).toBe(400);
    const response = await post({ action: "connect", version: STRAVA_CONSENT_VERSION, only_me: true });
    const url = new URL((await response.json()).url);
    expect(url.origin + url.pathname).toBe("https://www.strava.com/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: "4711", redirect_uri: "https://gymora.example/api/strava/callback", response_type: "code", scope: "activity:write", approval_prompt: "auto" });
    expect(verifyState(url.searchParams.get("state") ?? "", "client-secret-value")).toMatchObject({ user: "user-1", onlyMe: true });
  });

  it("disconnects: revokes in Strava, then forgets everything", async () => {
    db.tables.strava_connections = { data: connection(), error: null };
    rpcs({ strava_forget: () => true });
    const http = vi.fn(async () => new Response("", { status: 200 }));
    vi.stubGlobal("fetch", http);
    expect(await (await post({ action: "disconnect" })).json()).toEqual({ deleted: true });
    const [url, init] = http.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://www.strava.com/oauth/revoke");
    expect(String(init.body)).toContain("token=refresh-1");
    expect(db.rpc).toHaveBeenCalledWith("strava_forget", { p_user: "user-1" });
  });
});

describe("strava callback", () => {
  const callback = (query: Record<string, string>) => callbackGet(new Request(`https://gymora.example/api/strava/callback?${new URLSearchParams(query)}`));
  const state = (user = "user-1") => signState({ user, consent: STRAVA_CONSENT_VERSION, onlyMe: false }, "client-secret-value");
  const target = (response: Response) => new URL(response.headers.get("location") ?? "").searchParams.get("strava");

  it("refuses a missing or foreign state, a refusal and a missing write scope", async () => {
    expect(target(await callback({ state: "x.y", code: "c", scope: "read,activity:write" }))).toBe("expired");
    expect(target(await callback({ state: state(), error: "access_denied" }))).toBe("denied");
    expect(target(await callback({ state: state(), code: "c", scope: "read" }))).toBe("scope_missing");
    expect(target(await callback({ state: state("user-2"), code: "c", scope: "read,activity:write" }))).toBe("other_account");
  });

  it("stores the connection with encrypted tokens", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ access_token: "access-9", refresh_token: "refresh-9", expires_at: 1_900_000_000, scope: "read,activity:write", athlete: { id: 4242 } })));
    const response = await callback({ state: state(), code: "c", scope: "read,activity:write" });
    expect(response.headers.get("location")).toBe("https://gymora.example/member/profile?strava=connected#strava");
    const upsert = db.calls.find(call => call.table === "strava_connections" && call.method === "upsert");
    const stored = upsert?.args[0] as Record<string, unknown>;
    expect(stored).toMatchObject({ user_id: "user-1", athlete_id: 4242, consent_version: STRAVA_CONSENT_VERSION, only_me: false });
    expect(JSON.stringify(stored)).not.toContain("refresh-9");
    expect(decryptTokens(String(stored.token_ciphertext), KEY)).toEqual({ access_token: "access-9", refresh_token: "refresh-9" });
  });

  it("tells when the Strava account belongs to another member", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ access_token: "a", refresh_token: "r", expires_at: 1_900_000_000, scope: "activity:write", athlete: { id: 4242 } })));
    db.tables.strava_connections = { data: null, error: { code: "23505", message: "duplicate" } };
    expect(target(await callback({ state: state(), code: "c", scope: "activity:write" }))).toBe("athlete_in_use");
  });
});

describe("strava sync", () => {
  const deps = (http: ReturnType<typeof vi.fn>) => ({ admin: mockClient() as never, config: config(), http: http as never });

  it("posts each claimed training once and marks it done", async () => {
    db.tables.strava_connections = { data: connection(), error: null };
    rpcs({ strava_pending_trainings: () => [row("a1"), row("a2")], strava_claim_export: ({ p_checkin_id }) => p_checkin_id === "a1" });
    const http = vi.fn(async () => new Response("{}", { status: 201 }));
    expect(await syncStravaUser("user-1", deps(http))).toEqual({ status: "done", exported: 1 });
    expect(http).toHaveBeenCalledTimes(1);
    const [url, init] = http.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://www.strava.com/api/v3/activities");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer access-1");
    expect(db.rpc).toHaveBeenCalledWith("strava_finish_export", { p_user: "user-1", p_checkin_id: "a1", p_done: true });
  });

  it("releases the claim and stops on Strava's rate limit", async () => {
    db.tables.strava_connections = { data: connection(), error: null };
    rpcs({ strava_pending_trainings: () => [row("a1"), row("a2")], strava_claim_export: () => true });
    const http = vi.fn(async () => new Response("{}", { status: 429 }));
    expect(await syncStravaUser("user-1", deps(http))).toEqual({ status: "stopped", exported: 0, reason: "rate_limited" });
    expect(http).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith("strava_finish_export", { p_user: "user-1", p_checkin_id: "a1", p_done: false });
  });

  it("refreshes an expiring token and stores the new one", async () => {
    db.tables.strava_connections = { data: connection({ expires_at: new Date(Date.now() + 10 * 60_000).toISOString() }), error: null };
    rpcs({ strava_pending_trainings: () => [] });
    const http = vi.fn(async () => json({ access_token: "access-2", refresh_token: "refresh-2", expires_at: 1_900_000_000 }));
    expect(await syncStravaUser("user-1", deps(http))).toEqual({ status: "done", exported: 0 });
    expect(String((http.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain("grant_type=refresh_token");
    const update = db.calls.find(call => call.table === "strava_connections" && call.method === "update" && "token_ciphertext" in (call.args[0] as object));
    expect(decryptTokens(String((update?.args[0] as Record<string, unknown>).token_ciphertext), KEY)).toEqual({ access_token: "access-2", refresh_token: "refresh-2" });
  });

  it("forgets the connection when Strava no longer accepts it", async () => {
    db.tables.strava_connections = { data: connection({ expires_at: new Date().toISOString() }), error: null };
    rpcs({ strava_forget: () => true });
    expect(await syncStravaUser("user-1", deps(vi.fn(async () => json({ message: "Bad Request" }, 400))))).toEqual({ status: "disconnected" });
    expect(db.rpc).toHaveBeenCalledWith("strava_forget", { p_user: "user-1" });
    db.rpc.mockClear();
    db.tables.strava_connections = { data: connection(), error: null };
    rpcs({ strava_pending_trainings: () => [row("a1")], strava_claim_export: () => true, strava_forget: () => true });
    expect(await syncStravaUser("user-1", deps(vi.fn(async () => new Response("{}", { status: 401 }))))).toEqual({ status: "disconnected" });
    expect(db.rpc).toHaveBeenCalledWith("strava_forget", { p_user: "user-1" });
  });

  it("sends nothing after the consent text changed or without a connection", async () => {
    const http = vi.fn();
    db.tables.strava_connections = { data: connection({ consent_version: "2020-01" }), error: null };
    expect(await syncStravaUser("user-1", deps(http))).toEqual({ status: "consent_outdated" });
    db.tables.strava_connections = { data: null, error: null };
    expect(await syncStravaUser("user-1", deps(http))).toEqual({ status: "not_connected" });
    expect(http).not.toHaveBeenCalled();
  });
});

describe("strava webhook and cron", () => {
  it("answers the subscription check only with the verify token", async () => {
    const check = (token: string) => webhookGet(new Request(`https://gymora.example/api/strava/webhook?hub.mode=subscribe&hub.challenge=abc&hub.verify_token=${token}`));
    expect((await check("wrong-token-1234567")).status).toBe(403);
    expect(await (await check("verify-token-123456")).json()).toEqual({ "hub.challenge": "abc" });
  });

  it("forgets a connection after a revocation only when Strava confirms it", async () => {
    const event = (body: unknown) => webhookPost(new Request("https://gymora.example/api/strava/webhook", { method: "POST", body: JSON.stringify(body) }));
    expect((await event({ object_type: "activity", aspect_type: "create", object_id: 1, owner_id: 4242 })).status).toBe(200);
    expect(pendingAfter).toHaveLength(0);

    db.tables.strava_connections = { data: connection(), error: null };
    rpcs({ strava_forget: () => true });
    vi.stubGlobal("fetch", vi.fn(async () => json({ access_token: "access-3", refresh_token: "refresh-3", expires_at: 1_900_000_000 })));
    expect((await event({ object_type: "athlete", aspect_type: "update", object_id: 4242, owner_id: 4242, updates: { authorized: "false" } })).status).toBe(200);
    await pendingAfter.shift()?.();
    expect(db.rpc).not.toHaveBeenCalledWith("strava_forget", expect.anything());

    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Bad Request" }, 400)));
    await event({ object_type: "athlete", aspect_type: "update", object_id: 4242, owner_id: 4242, updates: { authorized: "false" } });
    await pendingAfter.shift()?.();
    expect(db.rpc).toHaveBeenCalledWith("strava_forget", { p_user: "user-1" });
  });

  it("runs the catch-up only with the cron secret", async () => {
    expect((await cronPost(new Request("https://gymora.example/api/cron/strava-sync", { method: "POST" }))).status).toBe(401);
    db.tables.strava_connections = { data: [], error: null };
    const response = await cronPost(new Request("https://gymora.example/api/cron/strava-sync", { method: "POST", headers: { authorization: "Bearer cron-secret-1234567890" } }));
    expect(await response.json()).toEqual({ members: 0, exported: 0, disconnected: 0 });
  });
});
