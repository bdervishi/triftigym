import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/partners/route";
afterEach(() => vi.unstubAllEnvs());
describe("partner API release gate", () => {
  it("does not pretend to save without configured infrastructure", async () => {
    vi.stubEnv("PARTNER_APPLICATIONS_ENABLED", "false");
    const response = await POST(new Request("http://127.0.0.1:3001/api/partners", { method: "POST", headers: { origin: "http://127.0.0.1:3001" }, body: "{}" }));
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty("reference");
  });
  it("rejects requests from another origin", async () => {
    const response = await POST(new Request("http://127.0.0.1:3001/api/partners", { method: "POST", headers: { origin: "https://other.example" }, body: "{}" }));
    expect(response.status).toBe(403);
  });
});
