import { existsSync, readdirSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortalContent, rendersOwnLiveData } from "@/components/portal-content";
import { RewardJourney } from "@/components/reward-journey";

vi.stubGlobal("React", React);
let pathname = "/member";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/live-area", () => ({ LiveArea: () => <div>LIVE_ACCOUNT_DATA</div> }));
vi.mock("@/components/admin-role-switcher", () => ({ AdminRoleSwitcher: () => <div>ADMIN_SWITCHER</div> }));

describe("Presentation separation", () => {
  afterEach(() => { pathname = "/member"; });
  it("does not expose the presentation or switcher to ordinary members", () => {
    const html = renderToStaticMarkup(<PortalContent area="member" isAdmin={false}><div>DEMO_CONTENT</div></PortalContent>);
    expect(html).toContain("LIVE_ACCOUNT_DATA");
    expect(html).not.toContain("DEMO_CONTENT");
    expect(html).not.toContain("ADMIN_SWITCHER");
  });
  it("opens admins on live data and offers the presentation only as an explicit switch", () => {
    const html = renderToStaticMarkup(<PortalContent area="admin" isAdmin><div>DEMO_CONTENT</div></PortalContent>);
    expect(html).toContain("ADMIN_SWITCHER");
    expect(html).toContain("LIVE_ACCOUNT_DATA");
    expect(html).not.toContain("DEMO_CONTENT");
  });
  it("labels the presentation as sample data without database changes", async () => {
    const { AdminRoleSwitcher } = await vi.importActual<typeof import("@/components/admin-role-switcher")>("@/components/admin-role-switcher");
    const html = renderToStaticMarkup(<AdminRoleSwitcher presenting onToggle={() => undefined} />);
    expect(html).toContain("Vorführung");
    expect(html).toContain("Keine Datenbankänderungen");
    expect(html).toContain("Live");
  });
  it("clearly distinguishes presentation points from money and health", () => {
    const html = renderToStaticMarkup(<RewardJourney visits={14} demo />);
    expect(html).toContain("Level 3");
    expect(html).toContain("keine Gesundheitsmessung");
    expect(html).toContain("kein Geldguthaben");
    expect(html).toContain("Animation vorführen");
  });
  it("renders the Live Floor page for ordinary members and gym staff instead of the generic table", () => {
    for (const [area, path] of [["member", "/member/live-floor"], ["gym", "/gym/live-floor"], ["admin", "/admin/live-floor"]] as const) {
      pathname = path;
      const html = renderToStaticMarkup(<PortalContent area={area} isAdmin={false}><div>LIVE_FLOOR_BOARD</div></PortalContent>);
      expect(html).toContain("LIVE_FLOOR_BOARD");
      expect(html).not.toContain("LIVE_ACCOUNT_DATA");
    }
  });
  it("shows every admin and studio page that has its own file", () => {
    for (const area of ["admin", "gym"]) for (const entry of readdirSync(`app/${area}`, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith("[") && existsSync(`app/${area}/${entry.name}/page.tsx`)) expect(rendersOwnLiveData(`/${area}/${entry.name}`), `/${area}/${entry.name}`).toBe(true);
    }
  });
  it("keeps all other portal pages on live account data", () => {
    for (const path of ["/member", "/member/rewards", "/gym/checkins", "/admin/gyms", "/member/live-floor-extra", "/member/zones", "/gym/zones/extra"]) expect(rendersOwnLiveData(path)).toBe(false);
    for (const path of ["/admin/leads", "/admin/pitches", "/member/live-floor", "/gym/live-floor/", "/gym/zones", "/admin/display", "/gym/usage"]) expect(rendersOwnLiveData(path)).toBe(true);
  });
});
