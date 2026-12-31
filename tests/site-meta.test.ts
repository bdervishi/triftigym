import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { PUBLIC_PATHS, SITE_URL, pageMeta } from "@/lib/site-meta";

const root = process.cwd();
const pageFile = (path: string) => join(root, "app", path, "page.tsx");

describe("public pages in search engines and shared links", () => {
  it("lists only pages that exist", () => {
    for (const path of PUBLIC_PATHS) expect(existsSync(pageFile(path)), path).toBe(true);
    expect(sitemap()).toHaveLength(PUBLIC_PATHS.length);
    expect(sitemap()[0].url).toBe(SITE_URL);
  });

  it("gives every listed page its own text and names its own address as the original", () => {
    for (const path of PUBLIC_PATHS.filter(item => item !== "/")) expect(readFileSync(pageFile(path), "utf8"), path).toContain(`path: "${path}"`);
    expect(readFileSync(pageFile("/"), "utf8")).toContain('canonical: "/"');
  });

  it("keeps the areas behind the login out", () => {
    const rules = robots().rules as { disallow: string[] };
    for (const area of ["/admin", "/gym", "/member", "/installateur"]) expect(rules.disallow).toContain(area);
    // The bar matches every address that starts with it, so no public page may start the same way.
    for (const path of PUBLIC_PATHS) expect(rules.disallow.some(area => path.startsWith(area)), path).toBe(false);
  });

  it("has a picture for every preview", () => {
    const pictures = readdirSync(join(root, "public/vorschau"));
    for (const name of ["start", "warteliste", "rechner", "spiel", "stadt", "partner", "live-floor", "rundgang"]) expect(pictures).toContain(`${name}.jpg`);
    const meta = pageMeta({ title: "A", description: "B", path: "/a", preview: "start", previewAlt: "C", shareTitle: "D", index: false });
    expect(meta.openGraph).toMatchObject({ title: "D", url: "/a" });
    expect(meta.robots).toEqual({ index: false });
  });
});

describe("start and partner page stay light", () => {
  it("does not load the sign-in code for the picture of the reception", () => {
    expect(readFileSync(join(root, "components/studio-wall.tsx"), "utf8")).not.toMatch(/auth|schemas|supabase/);
    for (const file of ["components/landing-page.tsx", "app/partners/page.tsx"]) expect(readFileSync(join(root, file), "utf8")).not.toMatch(/partner-onboarding"|auth-fields/);
  });
});
