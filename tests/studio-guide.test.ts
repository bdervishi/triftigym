import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_GYM_PHOTOS } from "@/lib/domain/gym-page";
import { portalViews } from "@/lib/portal/views";
import { DEMO_SCENES, GUIDE_HELP, GUIDE_STEPS, TABLET_LOCK, nextStep, readProgress } from "@/lib/studio-guide";

describe("studio guide", () => {
  it("links only to pages that exist", () => {
    const sections = Object.keys(portalViews.gym).map(section => `/gym/${section}`);
    for (const { link } of GUIDE_STEPS) if (link) expect(sections.includes(link.href) || existsSync(`app${link.href}/page.tsx`), link.href).toBe(true);
  });

  it("matches the app and promises no amounts", () => {
    const text = JSON.stringify([GUIDE_STEPS, GUIDE_HELP, DEMO_SCENES, TABLET_LOCK]);
    expect(text).toContain(`bis zu ${MAX_GYM_PHOTOS} Fotos`);
    expect(text).not.toMatch(/ß|CHF|Franken|\bdein/i);
  });

  it("continues with the first open step", () => {
    expect(nextStep([])).toBe("bewerben");
    expect(nextStep(["bewerben", "profil"])).toBe("freigabe");
    expect(nextStep(GUIDE_STEPS.map(step => step.id))).toBeNull();
  });

  it("survives broken or outdated saved progress", () => {
    for (const raw of [null, "", "{", "3", "[]", '{"done":"x"}']) expect(readProgress(raw)).toEqual({ done: [], tablet: "ipad" });
    expect(readProgress('{"done":["gibt-es-nicht","profil","profil"],"tablet":"android"}')).toEqual({ done: ["profil"], tablet: "android" });
  });
});
