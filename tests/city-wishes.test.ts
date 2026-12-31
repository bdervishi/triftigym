import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const answer = vi.hoisted(() => ({ count: 0 as number | null, error: null as { code: string } | null, filters: [] as unknown[][] }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ from: (table: string) => ({ select: (...columns: unknown[]) => { answer.filters.push([table, ...columns]); return { eq: (...f: unknown[]) => { answer.filters.push(f); return { not: async (...n: unknown[]) => { answer.filters.push(n); return { count: answer.count, error: answer.error }; } }; } }; } }) }) }));
import { quarterWishes } from "@/lib/city/wishes";

describe("wishes of a quarter", () => {
  beforeEach(() => { vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test"); Object.assign(answer, { count: 0, error: null, filters: [] }); });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
  it("counts confirmed entries only and fetches no rows", async () => {
    answer.count = 7; expect(await quarterWishes("8004")).toBe(7);
    expect(answer.filters).toEqual([["waitlist_entries", "id", { count: "exact", head: true }], ["postal_code", "8004"], ["confirmed_at", "is", null]]);
  });
  it("says nothing below five", async () => { answer.count = 4; expect(await quarterWishes("8004")).toBeNull(); answer.count = 5; expect(await quarterWishes("8004")).toBe(5); });
  it("leaves the page alone when the database does not answer or is not set up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); answer.error = { code: "42501" }; answer.count = null; expect(await quarterWishes("8004")).toBeNull();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", ""); expect(await quarterWishes("8004")).toBeNull();
  });
});
