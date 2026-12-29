import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PartnerOnboarding, PartnerStatus, PartnerWelcome, signSize } from "@/components/partner-onboarding";
import { WaitlistForm } from "@/components/waitlist";
import { ZURICH, ZURICH_COLUMNS, ZURICH_LAKE, ZURICH_ROWS } from "@/lib/domain/zurich";

// eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));

describe("Map of Zürich", () => {
  it("gives every postal code its own place, clear of the lake", () => {
    const places = ZURICH.map(item => `${item.row}/${item.column}`);
    for (let row = 0; row < ZURICH_LAKE.rows; row++) places.push(`${ZURICH_LAKE.row + row}/${ZURICH_LAKE.column}`);
    expect(new Set(places).size).toBe(places.length);
    expect(new Set(ZURICH.map(item => item.code)).size).toBe(24);
    for (const item of ZURICH) { expect(item.code).toMatch(/^80\d\d$/); expect(item.row).toBeLessThanOrEqual(ZURICH_ROWS); expect(item.column).toBeLessThanOrEqual(ZURICH_COLUMNS); }
  });
  it("is one group of named choices next to the ordinary fields", () => {
    const html = renderToStaticMarkup(<WaitlistForm source="direkt"><h1>Titel</h1></WaitlistForm>);
    expect(html.match(/type="radio"/g)).toHaveLength(24);
    expect(html).toContain('aria-label="8051 Schwamendingen"');
    for (const name of ["postalCode", "wish", "email", "consent"]) expect(html).toContain(`name="${name}"`);
  });
});

describe("Studio sign-up", () => {
  it("fits long names on the wall", () => {
    expect(signSize("Atlas")).toBe(12.5);
    for (const name of ["Kraftwerk Wiedikon", "Bewegungszentrumsgemeinschaft", "A".repeat(60)]) {
      const longest = Math.max(...name.split(" ").map(word => word.length));
      expect(signSize(name) * 0.6 * longest <= 78.5 || signSize(name) === 3).toBe(true);
    }
  });
  it("leads visitors to an account and applicants through the form", () => {
    const welcome = renderToStaticMarkup(<PartnerWelcome />);
    expect(welcome).toContain('href="/registrieren?next=%2Fpartners%2Fonboarding"'); expect(welcome).toContain('href="/login?next=%2Fpartners%2Fonboarding"');
    expect(renderToStaticMarkup(<PartnerOnboarding />)).toContain("Schritt 1 von 3");
    expect(existsSync("public/szenen/empfang.webp") && existsSync("public/szenen/flaeche.webp")).toBe(true);
  });
  it("opens the portal only after the approval", () => {
    const page = (status: string) => renderToStaticMarkup(<PartnerStatus application={{ id: "r-1", gym_name: "Atlas", status }} />);
    expect(page("accepted")).toContain('href="/gym"');
    for (const status of ["new", "reviewing", "rejected"]) { expect(page(status)).not.toContain('href="/gym"'); expect(page(status)).not.toContain("Portal ist offen"); }
    expect(page("rejected")).toContain("abgelehnt");
  });
});
