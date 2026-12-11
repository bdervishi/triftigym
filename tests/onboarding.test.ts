import { beforeEach, describe, expect, it, vi } from "vitest";
import { gymOnboardingSchema, memberOnboardingSchema } from "@/lib/schemas/onboarding";
const mocks = vi.hoisted(() => ({ user: { id: "admin-id" } as { id: string } | null, role: "platform_admin", rpc: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: mocks.user } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role } }) }) }) }),
    rpc: mocks.rpc,
  }),
}));
import { POST } from "@/app/api/admin/onboarding/route";
const gym = { requestId: "d9132a2e-bc19-49ba-bc1b-3a323141671f", name: "Test Gym", address: "Teststrasse 1", city: "Zürich", postalCode: "8000", description: "" };
function request(kind: string, body: unknown, origin = "https://trifti.example") {
  return new Request(`https://trifti.example/api/admin/onboarding?kind=${kind}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) });
}
beforeEach(() => { mocks.user = { id: "admin-id" }; mocks.role = "platform_admin"; mocks.rpc.mockReset(); });
describe("Onboarding validation and permissions", () => {
  it("validates addresses and rejects extra privilege fields", () => {
    expect(gymOnboardingSchema.safeParse(gym).success).toBe(true);
    expect(gymOnboardingSchema.safeParse({ ...gym, city: "" }).success).toBe(false);
    expect(memberOnboardingSchema.safeParse({ fullName: "Test Member", email: "a@example.com", role: "platform_admin" }).success).toBe(false);
  });
  it("normalizes email addresses", () => {
    expect(memberOnboardingSchema.parse({ fullName: "Test Member", email: "A@Example.com" }).email).toBe("a@example.com");
  });
  it("rejects cross-origin writes", async () => {
    expect((await POST(request("gym", gym, "https://evil.example"))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rejects unauthenticated requests", async () => {
    mocks.user = null;
    expect((await POST(request("gym", gym))).status).toBe(401);
  });
  it("rejects members and gym managers", async () => {
    for (const role of ["member", "gym_manager", "gym_owner"]) {
      mocks.role = role;
      expect((await POST(request("gym", gym))).status).toBe(403);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("returns success only after database confirms creation", async () => {
    mocks.rpc.mockResolvedValue({ data: "created-gym", error: null });
    expect((await POST(request("gym", gym))).status).toBe(201);
    expect(mocks.rpc).toHaveBeenCalledWith("admin_onboard_gym", expect.objectContaining({ p_request_id: gym.requestId }));
  });
  it("reports database failure rather than pretending to save", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await POST(request("gym", gym))).status).toBe(503);
  });
  it("does not create accounts without configured server credentials", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect((await POST(request("member", { fullName: "Test Member", email: "test@example.com" }))).status).toBe(503);
    vi.unstubAllEnvs();
  });
});
