import type { Metadata } from "next";

/** Public address of the site. The Vercel address serves the same pages, so every page names this one as the original. */
export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://www.gymora.ch").replace(/\/+$/, "");

/** Pictures in public/vorschau, made by tools/vorschau/vorschau.cjs. */
export type Preview = "start" | "warteliste" | "rechner" | "spiel" | "stadt" | "partner" | "live-floor" | "rundgang";

type PageInfo = { title: string; description: string; path: string; preview: Preview; previewAlt: string; /** Title in shared links; the page title by default. */ shareTitle?: string; index?: boolean };

/** Title, description, original address and link preview of a public page. A page without this shows the text of the start page when shared. */
export function pageMeta({ title, description, path, preview, previewAlt, shareTitle = title, index = true }: PageInfo): Metadata {
  return {
    title, description, alternates: { canonical: path },
    openGraph: { type: "website", locale: "de_CH", siteName: "Gymora", title: shareTitle, description, url: path, images: [{ url: `/vorschau/${preview}.jpg`, width: 1200, height: 630, alt: previewAlt }] },
    twitter: { card: "summary_large_image", title: shareTitle, description },
    ...(index ? {} : { robots: { index: false } }),
  };
}

/** Pages search engines should find, most important first. */
export const PUBLIC_PATHS = ["/", "/warteliste", "/rechner", "/spiel", "/stadt", "/partners", "/partners/onboarding", "/partners/anleitung", "/coach", "/agb", "/privacy", "/impressum", "/konto-loeschen"];
