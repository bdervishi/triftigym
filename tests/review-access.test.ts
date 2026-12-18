import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), review: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: () => ({
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.review }) }) }),
  }),
}));
import { POST } from "@/app/api/review/checkin-code/route";

const post = (origin = "https://gymora.example") => new Request("https://gymora.example/api/review/checkin-code", { method: "POST", headers: { origin } });

beforeEach(() => {
  db.reset();
  mocks.rpc.mockReset().mockResolvedValue({ data: { gym_name: "Gymora Testgym", location_name: "Testgym" }, error: null });
  mocks.review.mockReset().mockResolvedValue({ data: { user_id: "u" }, error: null });
});

describe("POST /api/review/checkin-code", () => {
  it("needs a signed-in user and the own origin", async () => {
    expect((await POST(post("https://evil.example"))).status).toBe(403);
    db.user = null;
    expect((await POST(post())).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("issues nothing for ordinary members or before migration 0026", async () => {
    mocks.review.mockResolvedValue({ data: null, error: null });
    expect(await (await POST(post())).json()).toEqual({ reviewer: false });
    mocks.review.mockResolvedValue({ data: null, error: { code: "PGRST205", message: "missing" } });
    expect(await (await POST(post())).json()).toEqual({ reviewer: false });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("gives a review account the current test-gym code", async () => {
    const response = await POST(post());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const body = await response.json();
    const [fn, args] = mocks.rpc.mock.calls[0] as [string, { p_user: string; p_plain_token: string; p_short_code: string; p_valid_until: string }];
    expect(fn).toBe("issue_review_checkin_code");
    expect(args.p_user).toBe(db.user?.id);
    expect(args.p_plain_token.length).toBeGreaterThanOrEqual(32);
    expect(args.p_short_code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(body).toMatchObject({ reviewer: true, code: `${args.p_short_code.slice(0, 4)}-${args.p_short_code.slice(4)}`, gymName: "Gymora Testgym", refreshAfterSeconds: 60 });
    expect(body).not.toHaveProperty("token");
  });

  it("says when the test gym is missing and hides other errors", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "test_gym_missing" } });
    let response = await POST(post());
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ reviewer: true, error: "test_gym_missing" });
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    response = await POST(post());
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("internal detail");
  });
});
