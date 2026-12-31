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
import { DELETE as removeEntry, GET as overview } from "@/app/api/admin/waitlist/route";
import { POST as visit } from "@/app/api/waitlist/visit/route";
import { POST as news } from "@/app/api/admin/waitlist/news/route";
import { trainingCost } from "@/lib/domain/training-cost";
import { channelName, waitlistChannels, waitlistFigures } from "@/lib/domain/waitlist";
import { mailSuggestion } from "@/lib/domain/mail-hint";
import { calculatorSource, citySource, waitlistSource, withOrigin } from "@/lib/domain/origin";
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
    expect(await (await overview()).json()).toEqual({ entries: [], calculatorUses: [], visits: [], salesOpen: false });
    // Before migration 0045 the rest still works.
    db.tables.waitlist_visits = { data: null, error: { code: "PGRST205" } };
    expect(await (await overview()).json()).toMatchObject({ entries: [], visits: null });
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

describe("Channels and entries", () => {
  const row = (source: string, confirmed = true) => ({ id: source, email: "a@example.test", postal_code: "8004", wish: null, source, created_at: "2027-01-04T10:00:00Z", confirmed_at: confirmed ? "2027-01-04T10:05:00Z" : null });
  it("adds up the direct way and the one through the calculator, and only gives a share with enough views", () => {
    const channels = waitlistChannels([row("reddit"), row("reddit-rechner"), row("reddit", false), row("flyer")], [{ day: "2027-01-04", source: "reddit", uses: 9 }],
      [{ day: "2027-01-04", source: "reddit", visits: 15 }, { day: "2027-01-05", source: "reddit-rechner", visits: 5 }, { day: "2027-01-05", source: "flyer", visits: 4 }]);
    expect(channels).toEqual([{ name: "reddit", visits: 20, calculator: 9, confirmed: 2, game: 0, city: 0, share: 10 }, { name: "flyer", visits: 4, calculator: 0, confirmed: 1, game: 0, city: 0, share: null }]);
    expect(waitlistChannels([row("rechner")], [], null)).toEqual([{ name: "rechner", visits: null, calculator: 0, confirmed: 1, game: 0, city: 0, share: null }]);
  });
  it("counts new entries of the last seven days", () => expect(waitlistFigures([row("a"), row("b")], [], Date.parse("2027-01-12T00:00:00Z")).lastWeek).toBe(0));
  it("turns a name into something that works in a link, also with -rechner behind it", () => {
    expect(channelName(" Laufgruppe Zürich-Wiedikon! ")).toBe("laufgruppe-zuerich-wie");
    expect(channelName("Café Höngg")).toBe("cafe-hoengg");
    for (const name of ["Laufgruppe Zürich-Wiedikon", "Café Höngg", "WhatsApp"]) expect(waitlistSource(`${channelName(name)}-rechner`)).toBe(`${channelName(name)}-rechner`);
  });
  it("counts views without anything about the person", async () => {
    expect((await visit(post({ source: "reddit", email: "x" }))).status).toBe(204);
    expect(db.rpc.mock.calls).toEqual([["count_waitlist_visit", { p_source: "reddit" }]]);
    expect((await visit(post({ source: "reddit" }, "https://evil.example"))).status).toBe(403);
  });
  it("deletes an entry, for admins only", async () => {
    expect((await removeEntry(post({ id: token }))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("admin_delete_waitlist_entry", { p_id: token });
    expect((await removeEntry(post({ id: "1" }))).status).toBe(400);
    expect((await removeEntry(post({ id: token }, "https://evil.example"))).status).toBe(403);
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await removeEntry(post({ id: token }))).status).toBe(403);
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect((await (await removeEntry(post({ id: token }))).json()).error).toMatch(/0045/);
    db.user = null;
    expect((await removeEntry(post({ id: token }))).status).toBe(401);
  });
});

describe("Message to the waiting list", () => {
  const text = { subject: "Das erste Studio ist dabei", body: "Hallo\n\nein Studio in Zürich ist dabei." };
  const calls = () => db.rpc.mock.calls.map(call => call[0]);
  it("tests to the admin's own address and only then counts as tested", async () => {
    db.rpc.mockResolvedValue({ data: token, error: null });
    expect((await news(post({ action: "test", ...text }))).status).toBe(200);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send.mock.calls[0][0]).toMatchObject({ to: ["member@example.test"], subject: "Test: Das erste Studio ist dabei" });
    expect(calls()).toEqual(["admin_save_waitlist_news", "admin_mark_waitlist_news_tested"]);
    db.rpc.mockClear(); mail.send.mockResolvedValue(false);
    expect((await news(post({ action: "test", ...text }))).status).toBe(502);
    expect(calls()).toEqual(["admin_save_waitlist_news"]);
  });
  it("sends nothing when the database refuses", async () => {
    for (const [message, status] of [["news_not_tested", 409], ["news_too_soon", 409], ["anything", 503]] as const) {
      db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message } });
      expect((await news(post({ action: "release", id: token, ...text }))).status).toBe(status);
    }
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect((await news(post({ action: "test", ...text }))).status).toBe(403);
    expect((await news(post({ action: "test", subject: "Zwei\nZeilen", body: text.body }))).status).toBe(400);
    expect((await news(post({ action: "stop", id: token }, "https://evil.example"))).status).toBe(403);
    expect(mail.send).not.toHaveBeenCalled();
  });
  it("always says who writes, why, and how to leave", () => {
    const sent = waitlistMailText({ id: "1", kind: "news", email: "x", token, ...text }, "https://gymora.example/");
    expect(sent.subject).toBe(text.subject);
    expect(sent.text).toMatch(/^Hallo/);
    expect(sent.text).toMatch(/Trifti GmbH/);
    expect(sent.text).toContain(`Abmelden: https://gymora.example/warteliste/abmelden?token=${token}`);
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

describe("On the way to the entry", () => {
  it("keeps the channel while somebody looks around", () => {
    expect(withOrigin("/warteliste", "WhatsApp")).toBe("/warteliste?von=whatsapp");
    expect(withOrigin("/#usp", "flyer")).toBe("/?von=flyer#usp");
    expect(withOrigin("/warteliste?von=rundgang", "flyer")).toBe("/warteliste?von=flyer");
  });
  it("leaves other links and unusable origins alone", () => {
    expect(withOrigin("/warteliste?von=rundgang", null)).toBe("/warteliste?von=rundgang");
    expect(withOrigin("/warteliste", "<script>")).toBe("/warteliste");
    for (const href of ["/partners", "/admin", "/registrieren", "/rundgang/anderes-studio"]) expect(withOrigin(href, "flyer")).toBe(href);
  });
  it("knows who came through the city, and from which channel", () => {
    expect(["direkt", "stadt", "instagram", "instagram-spiel", "instagram-stadt"].map(citySource)).toEqual(["stadt", "stadt", "instagram-stadt", "instagram-stadt", "instagram-stadt"]);
    expect(withOrigin("/warteliste?von=rundgang", "instagram-stadt")).toBe("/warteliste?von=instagram-stadt");
    const entry = { id: "1", email: "a@example.ch", postal_code: "8004", wish: null, source: "instagram-stadt", created_at: "2027-01-04", confirmed_at: "2027-01-04" };
    expect(waitlistChannels([entry, { ...entry, source: "stadt" }], [], null).map(c => [c.name, c.confirmed, c.city])).toEqual([["instagram", 1, 1], ["stadt", 1, 1]]);
  });
  it("marks the calculator once and keeps the channel", () => {
    expect(["direkt", "rechner", "flyer", "flyer-rechner"].map(calculatorSource)).toEqual(["rechner", "rechner", "flyer-rechner", "flyer-rechner"]);
  });
  it("asks about a likely typing mistake in the address", () => {
    for (const typo of ["gmial.com", "gmail.con", "gmail.ch", "gmai.com", "gmaill.com"]) expect(mailSuggestion(`Kim@${typo}`)).toBe("kim@gmail.com");
    expect(mailSuggestion("kim@bluwin.ch")).toBe("kim@bluewin.ch");
    expect(mailSuggestion("kim@hotmial.com")).toBe("kim@hotmail.com");
  });
  it("stays quiet with real addresses", () => {
    for (const domain of ["gmail.com", "mail.com", "ymail.com", "gmx.de", "gmx.at", "yahoo.de", "outlook.ch", "proton.me", "me.com", "studio-nord.ch", "uzh.ch"]) expect(mailSuggestion(`kim@${domain}`)).toBeNull();
    for (const text of ["", "kim", "kim@", "kim@gmail"]) expect(mailSuggestion(text)).toBeNull();
  });
});
