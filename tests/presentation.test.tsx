import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PortalContent } from "@/components/portal-content";
import { RewardJourney } from "@/components/reward-journey";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ usePathname: () => "/member", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/live-area", () => ({ LiveArea: () => <div>LIVE_ACCOUNT_DATA</div> }));
vi.mock("@/components/admin-role-switcher", () => ({ AdminRoleSwitcher: () => <div>ADMIN_SWITCHER</div> }));

describe("Presentation separation", () => {
  it("does not expose the presentation or switcher to ordinary members", () => {
    const html = renderToStaticMarkup(<PortalContent area="member" isAdmin={false}><div>DEMO_CONTENT</div></PortalContent>);
    expect(html).toContain("LIVE_ACCOUNT_DATA");
    expect(html).not.toContain("DEMO_CONTENT");
    expect(html).not.toContain("ADMIN_SWITCHER");
  });
  it("labels admin presentations and provides a live-data switch", () => {
    const html = renderToStaticMarkup(<PortalContent area="admin" isAdmin><div>DEMO_CONTENT</div></PortalContent>);
    expect(html).toContain("DEMO_CONTENT");
    expect(html).toContain("Live-Daten öffnen");
    expect(html).toContain("Keine Datenbankänderungen");
    expect(html).not.toContain("LIVE_ACCOUNT_DATA");
  });
  it("clearly distinguishes presentation points from money and health", () => {
    const html = renderToStaticMarkup(<RewardJourney visits={14} demo />);
    expect(html).toContain("Level 3");
    expect(html).toContain("keine Gesundheitsmessung");
    expect(html).toContain("kein Geldguthaben");
    expect(html).toContain("Animation vorführen");
  });
});
