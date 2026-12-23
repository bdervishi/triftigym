import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Answer = { data: unknown; error: unknown };
const state = vi.hoisted(() => ({ user: { data: { user: { id: "u1" } }, error: null } as Answer, profile: { data: { role: "gym_owner" }, error: null } as Answer, rpc: vi.fn() }));
const client = () => ({
  auth: { getUser: async () => state.user },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => state.profile }) }) }),
  rpc: state.rpc,
});
vi.mock("@supabase/ssr", () => ({ createServerClient: client }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => client() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect ${path}`); } }));
const { middleware } = await import("@/middleware");
const { requirePortalRole } = await import("@/lib/auth");
const { PATCH } = await import("@/app/api/admin/review-cases/route");

const visit = async (path: string) => { const target = (await middleware(new NextRequest(`https://gymora.example${path}`))).headers.get("location"); return target ? new URL(target).pathname : "stays"; };
const noAnswer = { data: { user: null }, error: Object.assign(new Error("fetch failed"), { name: "AuthRetryableFetchError", __isAuthError: true, status: 0 }) };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  state.user = { data: { user: { id: "u1" } }, error: null }; state.profile = { data: { role: "gym_owner" }, error: null };
  state.rpc.mockReset().mockResolvedValue({ data: null, error: null });
});

describe("Access to the portals", () => {
  it("follows the role", async () => {
    expect(await visit("/gym/qr")).toBe("stays");
    expect(await visit("/admin")).toBe("/member");
    state.profile = { data: null, error: null };
    expect(await visit("/gym/qr")).toBe("/member");
    await expect(requirePortalRole("gym")).rejects.toThrow("redirect /member");
    state.user = { data: { user: null }, error: null };
    expect(await visit("/gym/qr")).toBe("/login");
    await expect(requirePortalRole("gym")).rejects.toThrow("redirect /login");
  });

  it("neither opens nor sends anybody away while the database does not answer", async () => {
    state.profile = { data: null, error: { code: "57014" } };
    expect(await visit("/gym/qr")).toBe("stays");
    await expect(requirePortalRole("gym")).rejects.toThrow("profile_unavailable");
    await expect(requirePortalRole("admin")).rejects.toThrow("profile_unavailable");
    state.user = noAnswer;
    expect(await visit("/admin")).toBe("stays");
    await expect(requirePortalRole("admin")).rejects.toThrow("auth_unavailable");
  });
});

describe("Closing a review case", () => {
  const id = "3f0c6d53-0c1f-4c37-9a51-3f4f0b1f0a11";
  const close = async (body: unknown, origin = "https://gymora.example") => (await PATCH(new Request("https://gymora.example/api/admin/review-cases", { method: "PATCH", headers: { origin }, body: JSON.stringify(body) }))).status;
  it("passes the case on and translates refusals", async () => {
    expect(await close({ id })).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith("admin_close_review_case", { p_id: id });
    for (const [code, status] of [["42501", 403], ["P0002", 404], ["PGRST202", 503], ["XX000", 503]] as const) { state.rpc.mockResolvedValue({ data: null, error: { code } }); expect(await close({ id })).toBe(status); }
    state.rpc.mockClear();
    expect(await close({ id: "x" })).toBe(400);
    expect(await close({ id }, "https://other.example")).toBe(403);
    state.user = { data: { user: null }, error: null };
    expect(await close({ id })).toBe(401);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
