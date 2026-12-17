import { describe, expect, it } from "vitest";
import { demoSection, demoSummary } from "@/lib/portal/demo-data";
import { portalViews, type PortalArea } from "@/lib/portal/views";

describe("Presentation sample data", () => {
  it("covers every live portal section with the same view title", () => {
    for (const area of Object.keys(portalViews) as PortalArea[]) {
      for (const [section, view] of Object.entries(portalViews[area])) {
        const result = demoSection(area, section);
        expect(result, `${area}/${section}`).not.toBeNull();
        expect(result?.title).toBe(view.title);
        for (const row of result?.rows ?? []) expect(row.id, `${area}/${section}`).toBeTruthy();
      }
    }
    expect(demoSection("admin", "unknown")).toBeNull();
  });

  it("shows no gym payout amounts, because the compensation is not decided", () => {
    expect(demoSection("gym", "payouts")?.rows).toEqual([]);
    expect(demoSection("gym", "revenue")?.rows).toEqual([]);
    expect(demoSection("admin", "payouts")?.rows).toEqual([]);
    expect((demoSummary("gym") as { payouts: unknown[] }).payouts).toEqual([]);
  });

  it("labels the plan as an example and uses only placeholder contact data", () => {
    const plans = demoSection("admin", "memberships")?.rows ?? [];
    expect(plans.every(plan => String(plan.name).startsWith("Beispieltarif"))).toBe(true);
    const emails = (demoSection("admin", "members")?.rows ?? []).map(row => String(row.email));
    expect(emails.length).toBeGreaterThan(0);
    expect(emails.every(email => email.endsWith(".example"))).toBe(true);
  });

  it("gives the member home a membership, visits and rewards", () => {
    const member = demoSummary("member") as { name: string; membership: unknown; checkins: unknown[]; rewards: unknown[] };
    expect(member.name).toBeTruthy();
    expect(member.membership).not.toBeNull();
    expect(member.checkins.length).toBeGreaterThan(5);
    expect(member.rewards.length).toBeGreaterThan(5);
  });
});
