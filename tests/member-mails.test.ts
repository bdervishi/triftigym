import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockClient } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => mockClient() }));
import { POST } from "@/app/api/cron/member-mails/route";
import { memberMailText, sendOpenMemberMails, type MemberMail } from "@/lib/member-mails";

const mail: MemberMail = { id: "m1", kind: "welcome", email: "mia@example.test", name: "Mia Muster", ends_at: null, plan: "Basic", price: 100, currency: "CHF", reward: 5, minutes: 45, renews_at: "2027-01-06T00:00:00Z" };
const fetchMock = vi.fn();
const client = () => mockClient() as unknown as Parameters<typeof sendOpenMemberMails>[0];

beforeEach(() => {
  db.reset(); fetchMock.mockReset(); fetchMock.mockImplementation(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("RESEND_API_KEY", "re_test"); vi.stubEnv("MEMBER_MAIL_FROM", "Gymora <abo@gymora.example>"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/");
  db.rpc.mockImplementation(async (...args: unknown[]) => ({ data: args[0] === "claim_member_mails" ? [mail] : null, error: null }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Member mails", () => {
  it("writes each kind with the facts that matter", () => {
    expect(memberMailText(mail, "https://gymora.example/").text).toMatch(/^Hallo Mia\n[\s\S]*45 Minuten[\s\S]*CHF\s5/);
    const cancelled = memberMailText({ ...mail, kind: "cancelled", ends_at: "2027-01-06T00:00:00Z" }, "https://gymora.example");
    expect(cancelled.text).toContain("Es endet am 6. Januar 2027.");
    expect(cancelled.text).toContain("https://gymora.example/member/profile#abo");
    expect(memberMailText({ ...mail, kind: "payment_failed", name: null }, "https://gymora.example").text).toMatch(/^Hallo\n/);
    for (const kind of ["welcome", "payment_failed", "cancelled", "ended"] as const) expect(memberMailText({ ...mail, kind }, "https://x.example").text).not.toMatch(/ß|undefined|null/);
  });

  it("sends once and marks it", async () => {
    expect(await sendOpenMemberMails(client())).toEqual({ configured: true, sent: 1, failed: 0 });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["Idempotency-Key"]).toBe("member-mail-m1");
    expect(JSON.parse(init.body)).toMatchObject({ to: ["mia@example.test"], subject: "Willkommen bei Gymora" });
    expect(db.rpc).toHaveBeenCalledWith("mark_member_mail_sent", { p_id: "m1" });
  });

  it("does not mark a mail that Resend refused, and never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchMock.mockImplementation(async () => new Response("{}", { status: 422 }));
    expect(await sendOpenMemberMails(client())).toEqual({ configured: true, sent: 0, failed: 1 });
    expect(db.rpc).not.toHaveBeenCalledWith("mark_member_mail_sent", expect.anything());
    db.rpc.mockRejectedValue(new Error("down"));
    expect((await sendOpenMemberMails(client())).failed).toBe(1);
  });

  it("claims nothing without a sender address", async () => {
    vi.stubEnv("MEMBER_MAIL_FROM", "");
    expect((await sendOpenMemberMails(client())).configured).toBe(false);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("protects the cron endpoint", async () => {
    vi.stubEnv("CRON_SECRET", "0123456789abcdef");
    const call = (token: string) => POST(new Request("https://gymora.example/api/cron/member-mails", { method: "POST", headers: { authorization: `Bearer ${token}` } }));
    expect((await call("wrong")).status).toBe(401);
    expect(await (await call("0123456789abcdef")).json()).toMatchObject({ sent: 1 });
  });
});
