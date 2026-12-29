import { existsSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const own = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: "u1" } as { id: string } | null, upload: vi.fn(), sign: vi.fn() }));
const admin = vi.hoisted(() => ({ rpc: vi.fn(), list: vi.fn(), remove: vi.fn(), sign: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: async () => ({ rpc: own.rpc, auth: { getUser: async () => ({ data: { user: own.user } }) }, storage: { from: () => ({ createSignedUploadUrl: own.upload, createSignedUrls: own.sign }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabaseClient: () => ({ rpc: admin.rpc, storage: { from: () => ({ list: admin.list, remove: admin.remove, createSignedUrls: admin.sign }) } }) }));

import { POST } from "@/app/api/gym/tour/route";
import { arrivalYaw, isPanorama, project, wrap } from "@/lib/domain/tour";
import { DEMO_TOUR } from "@/lib/tour/demo";
import { loadTour } from "@/lib/tour/load";

const gymId = "b6333333-3333-4333-8333-333333333333", one = "c0000000-0000-4000-8000-000000000001", two = "c0000000-0000-4000-8000-000000000002";
const post = (body: unknown, origin = "https://gymora.example") => new Request("https://gymora.example/api/gym/tour", { method: "POST", headers: { origin }, body: JSON.stringify(body) });
const scene = { id: one, title: "Kraft", description: "", startYaw: 0, links: [] };
beforeEach(() => {
  vi.clearAllMocks(); vi.spyOn(console, "error").mockImplementation(() => undefined);
  own.user = { id: "u1" }; own.rpc.mockResolvedValue({ data: null, error: null }); admin.rpc.mockResolvedValue({ data: null, error: null });
  own.upload.mockResolvedValue({ data: { token: "t" }, error: null }); admin.list.mockResolvedValue({ data: [], error: null }); admin.remove.mockResolvedValue({ error: null });
  const signed = async (paths: string[]) => ({ data: paths.map(path => ({ path, signedUrl: `https://files.example/${path}` })), error: null });
  own.sign.mockImplementation(signed); admin.sign.mockImplementation(signed);
});

describe("Looking around", () => {
  it("places a way in the middle, to the side, and hides it behind the visitor", () => {
    expect(project({ yaw: 40, pitch: 10 }, { yaw: 40, pitch: 10 }, 0.7, 1.5)).toEqual({ x: expect.closeTo(0, 6), y: expect.closeTo(0, 6) });
    const right = project({ yaw: 60, pitch: 0 }, { yaw: 40, pitch: 0 }, 0.7, 1)!;
    expect(right.x).toBeCloseTo(Math.tan(20 * Math.PI / 180) / 0.7);
    expect(project({ yaw: 0, pitch: 20 }, { yaw: 0, pitch: 0 }, 0.7, 1)!.y).toBeGreaterThan(0);
    expect(project({ yaw: -170, pitch: 0 }, { yaw: 40, pitch: 0 }, 0.7, 1)).toBeNull();
    expect(project({ yaw: -175, pitch: 0 }, { yaw: 175, pitch: 0 }, 0.7, 1)!.x).toBeGreaterThan(0);
    expect(wrap(190)).toBe(-170);
  });
  it("arrives looking straight on when there is a way back", () => {
    expect(arrivalYaw("a", { startYaw: 5, links: [{ to: "a", yaw: -90, pitch: 0 }] })).toBe(90);
    expect(arrivalYaw("a", { startYaw: 5, links: [] })).toBe(5);
  });
  it("accepts only full panoramas", () => {
    expect(isPanorama(7680, 3840)).toBe(true); expect(isPanorama(4000, 3000)).toBe(false); expect(isPanorama(1000, 500)).toBe(false);
  });
});

describe("Sample tour", () => {
  it("has a picture for every area, only valid ways, and a way back for each", () => {
    for (const room of DEMO_TOUR.scenes) {
      for (const url of [room.url, room.previewUrl]) expect(existsSync(`public${url}`), String(url)).toBe(true);
      for (const link of room.links) expect(DEMO_TOUR.scenes.find(other => other.id === link.to)?.links.some(back => back.to === room.id), `${room.id} > ${link.to}`).toBe(true);
    }
  });
});

describe("Saving a tour", () => {
  it("saves with the caller's own rights and removes only old unused pictures", async () => {
    const old = "2020-01-01T00:00:00Z";
    admin.list.mockResolvedValue({ data: [{ id: "1", name: `${one}.jpg`, created_at: old }, { id: "2", name: `${two}.jpg`, created_at: old }, { id: "3", name: "fresh.jpg", created_at: new Date().toISOString() }], error: null });
    expect((await POST(post({ action: "save", gymId, published: true, scenes: [scene] }))).status).toBe(200);
    expect(own.rpc).toHaveBeenCalledWith("save_gym_tour", { p_gym_id: gymId, p_published: true, p_scenes: [scene] });
    expect(admin.remove).toHaveBeenCalledWith([`${gymId}/${two}.jpg`]);
  });
  it("deletes nothing when the database refuses, and refuses strangers and other sites", async () => {
    for (const [error, status] of [[{ code: "42501" }, 403], [{ code: "P0001", message: "tour_empty" }, 409], [{ code: "PGRST202" }, 503]] as const) {
      own.rpc.mockResolvedValue({ data: null, error });
      expect((await POST(post({ action: "save", gymId, published: true, scenes: [scene] }))).status).toBe(status);
    }
    expect(admin.list).not.toHaveBeenCalled();
    expect((await POST(post({ action: "save", gymId, published: true, scenes: [{ ...scene, title: "" }] }))).status).toBe(400);
    expect((await POST(post({ action: "upload_url", gymId }, "https://evil.example"))).status).toBe(403);
    own.user = null;
    expect((await POST(post({ action: "upload_url", gymId }))).status).toBe(401);
    expect(own.upload).not.toHaveBeenCalled();
  });
});

describe("Opening a tour", () => {
  const tour = { gymId, slug: "studio-nord", name: "Studio Nord", city: "Zürich", published: true, public: true, scenes: [scene] };
  it("shows a published tour to everybody", async () => {
    admin.rpc.mockResolvedValue({ data: tour, error: null }); own.user = null;
    const found = await loadTour("studio-nord");
    expect(found?.draft).toBe(false);
    expect(found?.tour.scenes[0].url).toBe(`https://files.example/${gymId}/${one}.jpg`);
  });
  it("shows a draft only to its editors", async () => {
    own.rpc.mockResolvedValue({ data: tour, error: null });
    expect((await loadTour("studio-nord"))?.draft).toBe(true);
    own.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await loadTour("studio-nord")).toBeNull();
    own.user = null;
    expect(await loadTour("studio-nord")).toBeNull();
    expect(await loadTour("../x")).toBeNull();
  });
  it("opens the sample without a database", async () => {
    expect((await loadTour("beispiel"))?.tour).toBe(DEMO_TOUR);
    expect(admin.rpc).not.toHaveBeenCalled();
  });
});
