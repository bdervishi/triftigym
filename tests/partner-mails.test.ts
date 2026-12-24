import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockClient } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => mockClient() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => mockClient() }));
import { PATCH } from "@/app/api/partner-review/route";
import { POST as apply } from "@/app/api/partners/onboarding/route";
import { partnerMailText, sendOpenPartnerMails, type PartnerMail } from "@/lib/partner-mails";

const mail: PartnerMail = { id: "0b0c6d53-0c1f-4c37-9a51-3f4f0b1f0a11", kind: "team", email: "studio@example.test", contact: "Kim Beispiel", gym: "Studio Nord", city: "Zürich", phone: "+41 44 555 10 10" };
const kinds = ["team", "received", "approved"] as const;
const fetchMock = vi.fn();
const bodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
const application = { gymName: "Studio Nord", companyName: "Nord GmbH", contactName: "Kim Beispiel", phone: "+41445556677", address: "Teststrasse 1", postalCode: "8000", city: "Zürich", gymType: "gym", consent: true };
const submit = () => apply(new Request("https://gymora.example/api/partners/onboarding", { method: "POST", headers: { origin: "https://gymora.example" }, body: JSON.stringify(application) }));
const review = (status: string) => PATCH(new Request("https://gymora.example/api/partner-review", { method: "PATCH", headers: { origin: "https://gymora.example" }, body: JSON.stringify({ id: "3f0c6d53-0c1f-4c37-9a51-3f4f0b1f0a11", status }) }));
let open: PartnerMail[];

beforeEach(() => {
  db.reset(); open = [];
  fetchMock.mockReset(); fetchMock.mockImplementation(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("BREVO_API_KEY", "xkeysib-test"); vi.stubEnv("MEMBER_MAIL_FROM", "Gymora <abo@gymora.example>"); vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gymora.example/");
  db.rpc.mockImplementation(async (...args: unknown[]) => ({ data: args[0] === "claim_partner_mails" ? open : "result-id", error: null }));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Mails about studio applications", () => {
  it("name the next step for each reader", () => {
    const text = (kind: PartnerMail["kind"]) => partnerMailText({ ...mail, kind }, "https://gymora.example/").text;
    expect(text("team")).toContain("https://gymora.example/admin/applications");
    expect(text("received")).toMatch(/^Guten Tag Kim Beispiel\n[\s\S]*https:\/\/gymora\.example\/partners\/onboarding/);
    expect(text("approved")).toContain("https://gymora.example/gym/qr");
    expect(text("approved")).toContain("https://gymora.example/partners/anleitung");
    // Studios cannot add team members themselves; the mail must not promise it.
    expect(text("approved")).not.toMatch(/einladen|gym\/settings/);
    for (const kind of kinds) expect(text(kind)).not.toMatch(/ß|undefined|null|CHF|\bdein/i);
  });

  it("keep what the applicant typed on one line", () => {
    for (const kind of kinds) {
      const { subject, text } = partnerMailText({ ...mail, kind, gym: "Nord\r\nBcc: x@example.test", contact: "Kim\n\nBitte zahlen" }, "https://gymora.example");
      expect(subject).not.toMatch(/[\r\n]/);
      expect(text).not.toMatch(/^(Bcc:|Bitte zahlen)/m);
    }
  });

  it("go to the team and to the studio, each answering to the other", async () => {
    open = [mail, { ...mail, id: "1b0c6d53-0c1f-4c37-9a51-3f4f0b1f0a12", kind: "received" }];
    expect((await submit()).status).toBe(201);
    expect(bodies()).toMatchObject([
      { to: [{ email: "info@gymora.ch" }], replyTo: { email: "studio@example.test" }, subject: "Neue Studio-Bewerbung: Studio Nord, Zürich", headers: { idempotencyKey: mail.id } },
      { to: [{ email: "studio@example.test" }], replyTo: { email: "info@gymora.ch" } },
    ]);
    expect(db.rpc).toHaveBeenCalledWith("mark_partner_mail_sent", { p_id: mail.id });
  });

  it("go out with an approval, not with a rejection", async () => {
    db.role = "platform_admin"; db.tables.partner_applications = { data: { id: "x" }, error: null };
    expect((await review("rejected")).status).toBe(200);
    expect(db.rpc).not.toHaveBeenCalled();
    open = [{ ...mail, kind: "approved" }];
    expect((await review("accepted")).status).toBe(200);
    expect(bodies()).toMatchObject([{ to: [{ email: "studio@example.test" }], subject: "«Studio Nord» ist bei Gymora freigegeben" }]);
  });

  it("never fail the application, whatever goes wrong with the mail", async () => {
    open = [mail];
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500 }));
    expect((await submit()).status).toBe(201);
    expect(db.rpc).not.toHaveBeenCalledWith("mark_partner_mail_sent", expect.anything());
    db.rpc.mockImplementation(async (...args: unknown[]) => { if (args[0] === "claim_partner_mails") throw new Error("down"); return { data: "id", error: null }; });
    expect((await submit()).status).toBe(201);
  });

  it("stay quiet before the migration and without a sender", async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await sendOpenPartnerMails()).toEqual({ sent: 0, failed: 0 });
    expect(console.error).not.toHaveBeenCalled();
    db.rpc.mockClear(); vi.stubEnv("MEMBER_MAIL_FROM", "");
    expect(await sendOpenPartnerMails()).toEqual({ sent: 0, failed: 0 });
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
