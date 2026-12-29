import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import boxes from "@/lib/portal/hero-boxes.json";
import { adminAttention, busiestHour, countdown, gymAttention, MAX_PLATES, MAX_STOREYS, memberAttention, memberBill, nextJob, street, trainingsThisMonth } from "@/lib/portal/cockpit";
import { demoCameraData, type CameraOrder } from "@/lib/camera/orders";

const now = new Date(2026, 11, 29, 12);
const visit = (gym: string, extra = {}) => ({ gym_id: gym, checked_in_at: new Date(2026, 11, 10, 18).toISOString(), status: "checked_out", ...extra });

describe("Objects on the dashboards", () => {
  it("has a picture for every piece", () => {
    for (let index = 0; index < MAX_PLATES; index++) for (const kind of ["p", "s"]) { expect(Object.keys(boxes.hantel)).toContain(`${kind}${index}`); expect(existsSync(`public/helden/hantel/${kind}${index}.webp`)).toBe(true); }
    for (const view of ["studio", "hoch"] as const) for (const name of [...Array.from({ length: 16 }, (_, index) => `f${index}`), "tablet", "kamera", "kamera-aus"]) { expect(Object.keys(boxes[view])).toContain(name); expect(existsSync(`public/helden/${view}/${name}.webp`)).toBe(true); }
  });
});

describe("Member", () => {
  it("counts finished trainings of this month only", () => {
    expect(trainingsThisMonth([visit("a"), visit("a", { status: "checked_in" }), visit("a", { status: "expired" }), visit("a", { checked_in_at: new Date(2026, 10, 30, 18).toISOString() })], now)).toBe(1);
  });
  it("shows the next invoice after the deduction, else the open balance", () => {
    const wallet = { balances: [{ currency: "CHF", amount: "40.00" }], deductions: [], membership: { renews_at: "2027-01-22T09:00:00Z", ends_at: null, price: "150.00", currency: "CHF" } };
    expect(memberBill({}, wallet)).toMatchObject({ kind: "next", amount: 110, price: 150 });
    expect(memberBill({}, { ...wallet, balances: [{ currency: "CHF", amount: 400 }] })).toMatchObject({ amount: 0 });
    expect(memberBill(null, { ...wallet, membership: null })).toEqual({ kind: "balance", amount: 40, currency: "CHF" });
    expect(memberBill(null, null)).toBeNull();
  });
  it("asks only for a running training or a failed payment", () => {
    expect(memberAttention({ status: "active" }, undefined, "")).toBeNull();
    expect(memberAttention({ status: "past_due" }, undefined, "")?.href).toBe("/member/profile");
    expect(memberAttention({ status: "past_due" }, visit("a"), "18:05")?.title).toContain("18:05");
  });
});

describe("Gym", () => {
  const camera = demoCameraData();
  it("puts a silent camera before the signature and ignores other studios", () => {
    expect(gymAttention([visit("a")], camera, String)?.label).toBe("Abnahme unterschreiben");
    const own = { ...camera, alerts: [{ ...camera.alerts![0], gym_id: camera.gyms[0].id }] };
    expect(gymAttention([visit("a")], own, String)?.title).toContain("Freihantel");
  });
  it("points to the QR code when nobody came, else to nothing", () => {
    expect(gymAttention([], null, String)).toMatchObject({ object: "tablet", href: "/gym/qr" });
    expect(gymAttention([visit("a")], null, String)).toBeNull();
  });
  it("names the busiest hour only with enough visits", () => {
    expect(busiestHour([visit("a")])).toBeNull();
    expect(busiestHour(Array.from({ length: 10 }, () => visit("a")))).toBe(18);
  });
});

describe("Admin", () => {
  it("lets houses grow with visits and never above the limit", () => {
    const gyms = [{ id: "a", name: "A", status: "approved" }, { id: "b", name: "B", status: "approved" }, { id: "c", name: "C", status: "pending" }];
    for (const count of [0, 1, 6, 7, 61, 999]) {
      const { houses, unit } = street(gyms, Array.from({ length: count }, () => visit("b")));
      expect(houses).toHaveLength(2);
      const b = houses.find(house => house.id === "b")!;
      expect(b.storeys).toBe(Math.max(1, Math.ceil(count / unit)));
      expect(b.storeys).toBeLessThanOrEqual(MAX_STOREYS);
      expect(houses.find(house => house.id === "a")!.storeys).toBe(1);
    }
  });
  it("orders what is open by urgency", () => {
    const applications = [{ id: "x", gym_name: "Studio X", contact_name: "Kim", city: "Zürich" }];
    expect(adminAttention({ openFraud: 0, applications: [] }, null)).toEqual([]);
    expect(adminAttention({ openFraud: 2, applications, billingProblems: [{ subscription_id: "sub_1", kind: "orphan" }] }, null).map(item => item.kind)).toEqual(["billing", "fraud", "application"]);
    expect(adminAttention({ openFraud: 0, applications }, { ...demoCameraData(), admin: false }).map(item => item.kind)).toEqual(["application"]);
  });
});

describe("Installer", () => {
  const camera = demoCameraData();
  const order = (status: CameraOrder["status"], extra = {}) => ({ ...camera.orders[0], id: status, status, ...extra }) as CameraOrder;
  it("takes the most urgent order and shows its cameras", () => {
    const job = nextJob([order("requested"), order("installation", { installation_at: "2027-01-04" }), order("live")], camera)!;
    expect(job.order.id).toBe("installation");
    expect(job.cameras).toHaveLength(4);
    expect(job.cameras.every(item => item.state === "planned")).toBe(true);
    expect(nextJob([order("live"), order("cancelled")], camera)).toBeNull();
  });
  it("marks unchecked cameras and steps back once the protocol is complete", () => {
    expect(nextJob([order("installed")], { packages: camera.packages, acceptances: [] })?.attention?.title).toBe("4 Kameras sind noch zu prüfen");
    const complete = nextJob([camera.orders[0]], camera)!;
    expect(complete.attention).toBeNull();
    expect(complete.cameras.every(item => item.state === "done")).toBe(true);
    expect(nextJob([camera.orders[0], order("site_visit")], camera)?.order.id).toBe("site_visit");
  });
  it("counts the days in words", () => {
    expect([0, 1, 5, -1, -3].map(days => countdown(new Date(2026, 11, 29 + days, 8).toISOString(), now))).toEqual(["heute", "morgen", "in 5 Tagen", "seit gestern fällig", "seit 3 Tagen fällig"]);
    expect(countdown(null)).toBeNull();
  });
});
