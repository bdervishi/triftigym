import { errorText } from "@/lib/error-text";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = {
  exchangeCodeForSession: vi.fn(async (_code: string) => ({ error: null as unknown })),
  verifyOtp: vi.fn(async (_args: unknown) => ({ error: null as unknown } as { error: unknown; data?: unknown })),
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

describe("sign-up links", () => {
  const signedUp = (next: unknown) => auth.verifyOtp.mockResolvedValue({ error: null, data: { user: { user_metadata: { signup_next: next } } } });
  const link = (query: string) => confirm(new Request(`https://gymora.test/auth/confirm?token_hash=th&${query}`)).then(location);
  it("lead back to the page the person registered for", async () => {
    signedUp("/partners/onboarding");
    expect(await link("type=email")).toBe("/partners/onboarding");
    expect(await link("type=email&next=/member/gyms")).toBe("/member/gyms");
    expect(await link("type=recovery")).toBe("/auth/passwort");
  });
  it("ignore anything that is not a page of this site", async () => {
    for (const next of [undefined, null, 7, "//evil.example", "https://evil.example"]) { signedUp(next); expect(await link("type=email")).toBe("/member"); }
  });
});

describe("texts for failed requests", () => {
  it("replace the browser's English messages and keep our own", () => {
    expect(errorText(new TypeError("Failed to fetch"), "x")).toMatch(/^Keine Verbindung/);
    expect(errorText(new SyntaxError("Unexpected token '<'"), "Speichern fehlgeschlagen.")).toBe("Speichern fehlgeschlagen.");
    expect(errorText(new Error("Dieser Code ist ungültig."), "x")).toBe("Dieser Code ist ungültig.");
    for (const nothing of [null, undefined, "text", new Error("")]) expect(errorText(nothing, "x")).toBe("x");
  });
});
