import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CityList } from "@/components/city/city-list";
import { MIN_WISHES, PLACES, QUARTER } from "@/lib/city/places";
import { LandingPage } from "@/components/landing-page";
import { MonthPlanner } from "@/components/marketing/month-planner";
import { nextBill, rhythmDays } from "@/lib/domain/training-month";
import { PartnerOnboarding, PartnerStatus, PartnerWelcome } from "@/components/partner-onboarding";
import { signSize } from "@/components/studio-wall";
import { WaitlistForm } from "@/components/waitlist";
import { ZURICH, ZURICH_COLUMNS, ZURICH_LAKE, ZURICH_ROWS } from "@/lib/domain/zurich";

// eslint-disable-next-line @next/next/no-img-element -- stand-in for next/image
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }));

describe("City", () => {
  const to = (path: string) => `${path}?von=stadt`;
  it("lists every studio as text and says that the sample is invented", () => {
    const html = renderToStaticMarkup(<CityList to={to} wishes={null} />);
    for (const place of PLACES) { expect(html).toContain(place.name); expect(html).toContain(place.tag); expect(html).toContain(`${place.door}?von=stadt`); }
    expect(html).toContain("Noch ist kein Studio dabei."); expect(html).toContain("/warteliste?von=stadt"); expect(PLACES.find(place => place.id === "beispiel")?.tag).toBe("Erfunden");
  });
  it("names a number of wishes only from the limit on", () => {
    expect(renderToStaticMarkup(<CityList to={to} wishes={MIN_WISHES - 1} />)).not.toContain("Leute wünschen sich"); expect(renderToStaticMarkup(<CityList to={to} wishes={MIN_WISHES} />)).toContain("5 Leute wünschen sich im Kreis 4 ein Studio");
  });
  it("arrives at the waiting list with the quarter already picked", () => {
    expect(ZURICH.some(item => item.code === QUARTER.code)).toBe(true); expect(renderToStaticMarkup(<WaitlistForm source="stadt" place={QUARTER.code}><h1>Titel</h1></WaitlistForm>)).toMatch(/type="radio"[^>]*checked=""[^>]*value="8004"/);
  });
});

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

describe("Home page", () => {
  it("never credits more than the plan costs", () => {
    expect(nextBill(0)).toEqual({ credit: 0, bill: 150 }); expect(nextBill(13)).toEqual({ credit: 65, bill: 85 }); expect(nextBill(30).bill).toBe(0); expect(nextBill(31).bill).toBe(0);
    expect(rhythmDays(3)).toHaveLength(13); expect(rhythmDays(3).slice(0, 4)).toEqual([1, 3, 5, 8]); expect(rhythmDays(9)).toEqual([]);
  });
  it("starts with a month that adds up", () => {
    const html = renderToStaticMarkup(<MonthPlanner />);
    expect(html.match(/data-day=/g)).toHaveLength(30); expect(html).toContain("13 Trainings zu CHF 5"); expect(html).toContain("CHF 85");
  });
  it("sells nothing before the sale is open", () => {
    const closed = renderToStaticMarkup(<LandingPage salesOpen={false} />), open = renderToStaticMarkup(<LandingPage salesOpen />);
    expect(closed).not.toContain("/registrieren"); expect(closed).toContain("Noch ist kein Studio dabei."); expect(closed).toContain('href="/warteliste"');
    expect(open).toContain('href="/registrieren"'); expect(open).not.toContain("Noch ist kein Studio dabei");
    for (const html of [closed, open]) { expect(html).not.toContain("pexels"); for (const id of ["how-it-works", "gyms", "usp"]) expect(html).toContain(`id="${id}"`); }
  });
});
