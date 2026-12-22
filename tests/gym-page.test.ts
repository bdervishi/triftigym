import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockClient } from "./helpers/supabase-mock";

vi.mock("@/lib/supabase/server", async () => (await import("./helpers/supabase-mock")).serverClientMock);
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => mockClient() }));
import { GET } from "@/app/api/gyms/[id]/route";
import { POST } from "@/app/api/gym/page/route";
import { mapsUrl, openStatus } from "@/lib/domain/gym-page";

const gym = "b1111111-1111-4111-8111-111111111111";
const path = `${gym}/c1111111-1111-4111-8111-111111111111.jpg`;
const read = (id = gym) => GET(new Request(`https://gymora.example/api/gyms/${id}`), { params: Promise.resolve({ id }) });
const change = (body: unknown, origin = "https://gymora.example") => POST(new Request("https://gymora.example/api/gym/page", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
beforeEach(() => db.reset());

describe("Opening status in Swiss time", () => {
  // 2026-07-01 is a Wednesday; Switzerland is UTC+2 in July and UTC+1 in January.
  const at = (iso: string) => new Date(iso);
  it("shows the closing time and handles two ranges a day", () => {
    const hours = { wed: "08:00-12:00, 14:00-18:00", thu: "06:00-22:00" };
    expect(openStatus(hours, at("2026-07-01T07:00:00Z"))).toEqual({ open: true, text: "Jetzt geöffnet, bis 12:00 Uhr" });
    expect(openStatus(hours, at("2026-07-01T10:30:00Z"))).toEqual({ open: false, text: "Jetzt geschlossen, öffnet heute um 14:00 Uhr" });
    expect(openStatus(hours, at("2026-07-01T16:00:00Z"))).toEqual({ open: false, text: "Jetzt geschlossen, öffnet morgen um 06:00 Uhr" });
    expect(openStatus(hours, at("2026-07-03T10:00:00Z"))).toEqual({ open: false, text: "Jetzt geschlossen, öffnet am Mittwoch um 08:00 Uhr" });
    expect(openStatus(hours, at("2026-01-07T07:30:00Z"))?.open).toBe(true);
    expect(openStatus(hours, at("2026-01-07T06:30:00Z"))?.open).toBe(false);
  });
  it("handles nights, round-the-clock studios, one day a week and missing hours", () => {
    expect(openStatus({ tue: "18:00-02:00" }, at("2026-06-30T23:00:00Z"))).toEqual({ open: true, text: "Jetzt geöffnet, bis 02:00 Uhr" });
    const always = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map(day => [day, "00:00-24:00"]));
    expect(openStatus(always, at("2026-07-01T10:00:00Z"))).toEqual({ open: true, text: "Rund um die Uhr geöffnet" });
    expect(openStatus({ wed: "08:00-12:00" }, at("2026-07-01T12:00:00Z"))).toEqual({ open: false, text: "Jetzt geschlossen, öffnet am Mittwoch um 08:00 Uhr" });
    expect(openStatus({}, at("2026-07-01T12:00:00Z"))).toBeNull();
  });
});

describe("Studio page", () => {
  it("shows contact, hours of the oldest location, amenities, counts and signed photos", async () => {
    db.tables.gyms = { data: { id: gym, name: "Muster & Co", address: "Weg 1", postal_code: "8000", city: "Zürich", phone: null, amenities: ["showers"], gym_locations: [
      { opening_hours: { tue: "08:00-10:00" }, created_at: "2026-02-01" }, { opening_hours: { mon: "06:00-22:00" }, created_at: "2026-01-01" }] }, error: null };
    db.tables.gym_photos = { data: [{ id: "p1", path, is_cover: true }], error: null };
    db.rpc.mockResolvedValue({ data: [{ category: "Kraft", count: 3 }], error: null });
    db.storage.createSignedUrls.mockResolvedValue({ data: [{ path, signedUrl: "https://files.example/1" }], error: null });
    const response = await read();
    expect(response.headers.get("cache-control")).toContain("private");
    expect(await response.json()).toMatchObject({ ready: true, gym: { name: "Muster & Co", phone: "", openingHours: { mon: "06:00-22:00" }, amenities: ["showers"], photos: [{ id: "p1", url: "https://files.example/1", cover: true }], devices: [{ category: "Kraft", count: 3 }] } });
    expect(mapsUrl({ name: "Muster & Co", address: "Weg 1", postalCode: "8000", city: "Zürich" })).toContain("destination=Muster%20%26%20Co%2C%20Weg%201%2C%208000%20Z%C3%BCrich");
  });
  it("hides unknown studios and needs a session", async () => {
    expect((await read("x")).status).toBe(404);
    expect((await read()).status).toBe(404);
    db.user = null;
    expect((await read()).status).toBe(401);
  });
});

describe("Studio page editing", () => {
  it("saves only known amenities and checks the origin", async () => {
    expect((await change({ action: "amenities", gym_id: gym, amenities: ["showers"] })).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("set_gym_amenities", { p_gym_id: gym, p_amenities: ["showers"] });
    expect((await change({ action: "amenities", gym_id: gym, amenities: ["helipad"] })).status).toBe(400);
    expect((await change({ action: "amenities", gym_id: gym, amenities: [] }, "https://evil.example")).status).toBe(403);
  });
  it("hands out an upload link, removes files over the limit and never touches files of refused callers", async () => {
    db.storage.createSignedUploadUrl.mockResolvedValue({ data: { token: "t" }, error: null });
    const link = await (await change({ action: "upload_url", gym_id: gym })).json();
    expect(link).toMatchObject({ token: "t", bucket: "gym-photos" });
    expect(link.path.startsWith(`${gym}/`)).toBe(true);
    db.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "not_allowed" } });
    expect((await change({ action: "register", gym_id: gym, path })).status).toBe(403);
    expect((await change({ action: "delete", photo_id: gym })).status).toBe(403);
    expect(db.storage.remove).not.toHaveBeenCalled();
    db.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message: "photo_limit" } });
    expect((await change({ action: "register", gym_id: gym, path })).status).toBe(409);
    expect(db.storage.remove).toHaveBeenCalledWith("gym-photos", [path]);
    db.rpc.mockResolvedValue({ data: path, error: null });
    expect((await change({ action: "delete", photo_id: gym })).status).toBe(200);
    expect(db.storage.remove).toHaveBeenCalledTimes(2);
  });
});
