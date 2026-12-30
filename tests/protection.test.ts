import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import films from "@/tools/filme/texte.json";

describe("headers", () => {
  it("keeps other sites from framing any page", async () => {
    const rules = await nextConfig.headers!();
    const all = rules.find(rule => rule.source === "/:path*")!.headers;
    const value = (key: string) => all.find(header => header.key === key)?.value;
    expect(value("Content-Security-Policy")).toContain("frame-ancestors 'self'");
    expect(value("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(value("X-Content-Type-Options")).toBe("nosniff");
  });
});

describe("films on our own pages", () => {
  it.each(Object.entries(films))("%s ends with words that stay true", (_, film) => {
    expect(film.web.join(" ")).not.toMatch(/noch ist kein|gymora\.ch/i);
  });
  it.each(Object.keys(films))("%s has its film and its still picture", name => {
    for (const end of ["mp4", "webp"]) expect(existsSync(`public/filme/${name}.${end}`)).toBe(true);
  });
});
