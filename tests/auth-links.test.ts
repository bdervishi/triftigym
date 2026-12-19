import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = {
  exchangeCodeForSession: vi.fn(async (_code: string) => ({ error: null as unknown })),
  verifyOtp: vi.fn(async (_args: unknown) => ({ error: null as unknown })),
};
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ auth }) }));

const { GET: callback } = await import("@/app/auth/callback/route");
const { GET: confirm } = await import("@/app/auth/confirm/route");
const location = (response: Response) => { const url = new URL(response.headers.get("location") ?? ""); return url.pathname + url.search; };

beforeEach(() => {
  auth.exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
  auth.verifyOtp.mockReset().mockResolvedValue({ error: null });
});

describe("password reset links", () => {
  it("sends a valid reset code to the new-password page", async () => {
    const response = await callback(new Request("https://gymora.test/auth/callback?code=abc&next=%2Fauth%2Fpasswort"));
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(location(response)).toBe("/auth/passwort");
  });

  it("sends a failed reset code back to the reset form, other failures to the login", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { message: "code verifier missing" } });
    expect(location(await callback(new Request("https://gymora.test/auth/callback?code=abc&next=%2Fauth%2Fpasswort")))).toBe("/login?mode=reset&error=callback");
    expect(location(await callback(new Request("https://gymora.test/auth/callback?code=abc")))).toBe("/login?error=callback");
  });

  it("verifies a token hash and lands on the new-password page", async () => {
    const response = await confirm(new Request("https://gymora.test/auth/confirm?token_hash=th&type=recovery"));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "th" });
    expect(location(response)).toBe("/auth/passwort");
  });

  it("refuses unknown types, missing hashes, foreign redirects and expired tokens", async () => {
    expect(location(await confirm(new Request("https://gymora.test/auth/confirm?token_hash=th&type=sms")))).toBe("/login?error=callback");
    expect(location(await confirm(new Request("https://gymora.test/auth/confirm?type=recovery")))).toBe("/login?error=callback");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(location(await confirm(new Request("https://gymora.test/auth/confirm?token_hash=th&type=signup&next=%2F%2Fevil.example")))).toBe("/member");
    auth.verifyOtp.mockResolvedValue({ error: { message: "expired" } });
    expect(location(await confirm(new Request("https://gymora.test/auth/confirm?token_hash=th&type=recovery")))).toBe("/login?mode=reset&error=callback");
  });
});
