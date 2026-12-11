import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLeadSchema, updateLeadSchema } from "@/lib/schemas/leads";
import { emptyLead, isFollowUpDue, leadsCsv, outreachDraft, researchLinks } from "@/lib/domain/leads";
const state = vi.hoisted(() => ({ user: { id: "admin" } as { id: string } | null, role: "platform_admin", error: null as { code: string } | null, data: null as Record<string, unknown> | null, from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, from: state.from }) }));
import { GET, POST, PATCH } from "@/app/api/admin/leads/route";
const valid = { ...emptyLead, name: "Gym Alpha", city: "Zürich" };
const id = "d9d3cc9d-bad6-4d30-a55d-886c54e39550";
const request = (body: unknown, origin = "https://gymora.example") => new Request("https://gymora.example/api/admin/leads", { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => {
  state.user = { id: "admin" }; state.role = "platform_admin"; state.error = null; state.data = { ...valid, id, next_follow_up: null };
  state.from.mockReset().mockImplementation(() => {
    const query = { select: vi.fn(() => query), eq: vi.fn(() => query), insert: vi.fn(() => query), update: vi.fn(() => query), order: vi.fn(() => query), range: vi.fn(async () => ({ data: [state.data], error: state.error, count: 1 })), single: vi.fn(async () => ({ data: { role: state.role } })), maybeSingle: vi.fn(async () => ({ data: state.data, error: state.error })) };
    return query;
  });
});
describe("Lead data validation", () => {
  it("accepts a minimal prospect and rejects injected fields", () => {
    expect(createLeadSchema.safeParse(valid).success).toBe(true);
    for (const extra of [{ created_by: "other" }, { last_contacted_at: new Date().toISOString() }, { role: "platform_admin" }]) expect(createLeadSchema.safeParse({ ...valid, ...extra }).success).toBe(false);
  });
  it("rejects executable links, credentials, invalid dates and invalid email", () => {
    for (const website of ["javascript:alert(1)","data:text/html,test","https://user:password@example.com"])
      expect(createLeadSchema.safeParse({ ...valid, website }).success).toBe(false);
    for (const next_follow_up of ["2026-02-30","tomorrow","2026-13-01"]) expect(createLeadSchema.safeParse({ ...valid, next_follow_up }).success).toBe(false);
    expect(createLeadSchema.safeParse({ ...valid, email: "bad" }).success).toBe(false);
  });
  it("requires a concurrency token and coherent contact state", () => {
    expect(updateLeadSchema.safeParse({ ...valid,id }).success).toBe(false);
    expect(updateLeadSchema.safeParse({ ...valid,id,expected_updated_at:new Date().toISOString(),mark_contacted:true,status:"do_not_contact" }).success).toBe(false);
  });
});
describe("Private admin lead API", () => {
  it("rejects unauthenticated and non-admin requests before reading leads", async () => {
    state.user = null;
    expect((await GET(request(null))).status).toBe(401);
    expect((await POST(request(valid))).status).toBe(401);
    state.user = { id: "member" }; state.role = "member";
    expect((await GET(request(null))).status).toBe(403);
    expect((await PATCH(request(valid))).status).toBe(403);
    expect(state.from.mock.calls.every(([table]) => table === "profiles")).toBe(true);
  });
  it("rejects cross-origin writes and invalid fields", async () => {
    expect((await POST(request(valid,"https://other.example"))).status).toBe(403);
    expect((await PATCH(request(valid,"https://other.example"))).status).toBe(403);
    expect((await POST(request({ ...valid, website:"javascript:alert(1)" }))).status).toBe(400);
  });
  it("reports duplicate and stale writes instead of claiming success", async () => {
    state.error = { code: "23505" };
    expect((await POST(request(valid))).status).toBe(409);
    state.error = null; state.data = null;
    expect((await PATCH(request({ ...valid,id,expected_updated_at:new Date().toISOString() }))).status).toBe(409);
  });
  it("returns an explicit setup error when the table is absent", async () => {
    state.error = { code: "PGRST205" };
    expect((await GET(request(null))).status).toBe(503);
  });
  it("normalizes null dates and disables caching", async () => {
    const response = await GET(request(null));
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await response.json()).leads[0].next_follow_up).toBe("");
    expect((await POST(request(valid))).status).toBe(201);
  });
});
describe("Outreach workflow", () => {
  it("never drafts for excluded prospects or includes them as due", () => {
    for (const status of ["do_not_contact","lost","won"] as const) {
      const lead = { ...valid,status,next_follow_up:"2026-01-01" };
      expect(outreachDraft(lead,"email","Anna","https://gymora.ch/partners",false)).toBe("");
      expect(isFollowUpDue(lead,"2026-09-18")).toBe(false);
    }
    expect(isFollowUpDue({ ...valid,next_follow_up:"2026-09-18" },"2026-09-18")).toBe(true);
  });
  it("encodes research terms without introducing URL parameters", () => {
    const links = researchLinks("Zürich & Luzern","Fitness & Yoga");
    expect(new URL(links[0].url).searchParams.get("query")).toBe("Fitness & Yoga Zürich & Luzern");
    expect(links).toHaveLength(5);
  });
  it("escapes CSV quotes, line breaks and spreadsheet formulas", () => {
    const csv=leadsCsv([{ ...valid,id,created_at:"",updated_at:"",last_contacted_at:null,name:'=HYPERLINK("x")',notes:"hello\nworld",phone:"+41445556677" }]);
    expect(csv).toContain('"\'=HYPERLINK(""x"")"');
    expect(csv).toContain('"\'+41445556677"');
    expect(csv).toContain('"hello\nworld"');
  });
});
