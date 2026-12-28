import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./helpers/supabase-mock";

const mail = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ rpc: (...args: unknown[]) => db.rpc(...args) }) }));
vi.mock("@/lib/mail", () => ({ sendMail: mail.send }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { POST as join } from "@/app/api/waitlist/route";
import { POST as confirm } from "@/app/api/waitlist/confirm/route";
import { POST as leave } from "@/app/api/waitlist/leave/route";
import { POST as sales } from "@/app/api/admin/sales/route";
import { GET as overview } from "@/app/api/admin/waitlist/route";
import { trainingCost } from "@/lib/domain/training-cost";
import { waitlistFigures } from "@/lib/domain/waitlist";
import { waitlistSource } from "@/lib/schemas/waitlist";
import { sendOpenWaitlistMails, waitlistMailText } from "@/lib/waitlist-mails";

const token = "a0bce1a3-8080-4d6a-a6d0-f45ff642a780";
const entry = { email: " Kim@Example.test", postalCode: "8004", wish: "Gym Nord", source: "reddit", consent: true, website: "" };
const post = (body: unknown, origin = "https://gymora.example") => new Request("https://gymora.example/api/waitlist", { method: "POST", headers: { origin, "x-forwarded-for": "203.0.113.9" }, body: JSON.stringify(body) });

beforeEach(() => {
  db.reset(); mail.send.mockReset().mockResolvedValue(true); vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("BREVO_API_KEY", "x"); vi.stubEnv("MEMBER_MAIL_FROM", "Gymora <a@b.test>"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "key");
});
afterEach(() => vi.unstubAllEnvs());

describe("Joining the waiting list", () => {
  it("stores the entry without the plain IP address and sends the confirmation", async () => {
    db.rpc.mockImplementation(async name => name === "join_waitlist" ? { data: "ok", error: null } : name === "claim_waitlist_mails" ? { data: [{ id: "m1", kind: "confirm", email: "kim@example.test", token }], error: null } : { data: null, error: null });
    expect((await join(post(entry))).status).toBe(201);
    const args = db.rpc.mock.calls[0][1] as Record<string, string>;
    expect(args).toMatchObject({ p_email: "kim@example.test", p_postal_code: "8004", p_wish: "Gym Nord", p_source: "reddit" });
    expect(args.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: ["kim@example.test"], idempotencyKey: "m1" }));
    expect(db.rpc).toHaveBeenCalledWith("mark_waitlist_mail_sent", { p_id: "m1" });
  });
  it("needs consent, a real address, a Swiss postcode and the own origin", async () => {
    expect((await join(post({ ...entry, consent: false }))).status).toBe(400);
    expect((await (await join(post({ ...entry, email: "kim" }))).json()).error).toMatch(/E-Mail/);
    expect((await (await join(post({ ...entry, postalCode: "0800" }))).json()).error).toMatch(/Postleitzahl/);
    expect((await join(post(entry, "https://evil.example"))).status).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("ignores bots that fill in the hidden field", async () => {
    expect((await join(post({ ...entry, website: "https://spam.example" }))).status).toBe(201);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("reports the limit and database problems", async () => {
    db.rpc.mockResolvedValue({ data: "too_many", error: null });
    expect((await join(post(entry))).status).toBe(429);
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect((await join(post(entry))).status).toBe(503);
  });
});

describe("Links from the mails", () => {
  it("confirms, and says when the link is too old", async () => {
    db.rpc.mockResolvedValue({ data: "already", error: null });
    expect((await confirm(post({ token }))).status).toBe(200);
    db.rpc.mockResolvedValue({ data: "not_found", error: null });
    expect((await confirm(post({ token }))).status).toBe(404);
    expect((await confirm(post({ token: "kaputt" }))).status).toBe(400);
  });
  it("lets people leave, also twice", async () => {
    db.rpc.mockResolvedValue({ data: false, error: null });
    expect((await leave(post({ token }))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("leave_waitlist", { p_token: token });
  });
  it("asks for the confirmation first and offers leaving afterwards", () => {
    const first = waitlistMailText({ id: "1", kind: "confirm", email: "x", token }, "https://gymora.example/");
    expect(first.text).toContain(`https://gymora.example/warteliste/bestaetigen?token=${token}`);
    const second = waitlistMailText({ id: "2", kind: "welcome", email: "x", token }, "https://gymora.example");
    expect(second.text).toContain(`https://gymora.example/warteliste/abmelden?token=${token}`);
    expect(second.text).toMatch(/Noch ist kein Studio dabei/);
    expect(first.text + second.text).not.toMatch(/ß/);
  });
  it("leaves a failed mail open and stays quiet before the migration", async () => {
    mail.send.mockResolvedValue(false);
    db.rpc.mockResolvedValue({ data: [{ id: "m1", kind: "confirm", email: "x", token }], error: null });
    expect(await sendOpenWaitlistMails({ rpc: db.rpc as never })).toEqual({ sent: 0, failed: 1 });
    expect(db.rpc).not.toHaveBeenCalledWith("mark_waitlist_mail_sent", expect.anything());
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await sendOpenWaitlistMails({ rpc: db.rpc as never })).toEqual({ sent: 0, failed: 0 });
  });
});

describe("Admin", () => {
  it("shows the list to platform admins only", async () => {
    expect((await overview()).status).toBe(403);
    db.role = "platform_admin"; db.tables.waitlist_entries = { data: [], error: null }; db.tables.calculator_uses = { data: [], error: null };
    expect(await (await overview()).json()).toEqual({ entries: [], calculatorUses: [], salesOpen: false });
    db.tables.waitlist_entries = { data: null, error: { code: "PGRST205" } };
    expect((await (await overview()).json()).error).toMatch(/0042/);
  });
  it("switches the sale through the checked database function", async () => {
    expect((await sales(post({ open: true }))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("admin_set_sales_open", { p_open: true });
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await sales(post({ open: true }))).status).toBe(403);
    expect((await sales(post({ open: "ja" }))).status).toBe(400);
  });
  it("counts only confirmed addresses and joins the same wish in different spelling", () => {
    const row = (id: string, wish: string | null, source: string, ok = true) => ({ id, email: `${id}@example.test`, postal_code: "8004", wish, source, created_at: "2027-01-04T10:00:00Z", confirmed_at: ok ? "2027-01-04T10:05:00Z" : null });
    const figures = waitlistFigures([row("a", "Gym Nord", "reddit"), row("b", "gym nord", "reddit-rechner"), row("c", null, "direkt"), row("d", "Andere", "reddit", false)], [{ day: "2027-01-04", source: "reddit", uses: 8 }, { day: "2027-01-05", source: "reddit", uses: 2 }]);
    expect(figures).toMatchObject({ confirmed: 3, open: 1, withWish: 2, viaCalculator: 1, calculatorUses: 10, calculatorShare: 10 });
    expect(figures.wishes).toEqual([{ label: "Gym Nord", value: 2 }]);
  });
});

describe("Cost calculator", () => {
  it("compares today's price with the example plan honestly", () => {
    expect(trainingCost(90, "month", 6)).toEqual({ monthly: 90, perVisit: 15, gymoraMonthly: 120, gymoraPerVisit: 20, cheaperFrom: 13 });
    expect(trainingCost(1200, "year", 20)).toMatchObject({ monthly: 100, perVisit: 5, gymoraMonthly: 50 });
    expect(trainingCost(150, "month", 30)).toMatchObject({ gymoraMonthly: 0, cheaperFrom: 1 });
  });
  it("rejects unusable input", () => {
    for (const [price, visits] of [[0, 5], [NaN, 5], [-10, 5], [90, 0], [90, 31], [90, 2.5]]) expect(trainingCost(price, "month", visits)).toBeNull();
  });
  it("keeps only simple origins", () => {
    expect([waitlistSource("Reddit"), waitlistSource("<b>"), waitlistSource(undefined), waitlistSource(["a", "b"])]).toEqual(["reddit", "direkt", "direkt", "direkt"]);
  });
});
