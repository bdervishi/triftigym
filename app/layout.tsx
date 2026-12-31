import type { Metadata } from "next";
import "./globals.css";
import "./marketing.css";
import "./portal-enhancements.css";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./portal-ui.css";
import "./cockpit.css";
import "./effects.css";
import { SITE_URL } from "@/lib/site-meta";

export const metadata: Metadata = {
  title: { default: "Gymora — ein Fitness-Abo für viele Studios", template: "%s — Gymora" },
  icons: { icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/branding/gymora-icon.svg", type: "image/svg+xml", sizes: "any" }, { url: "/branding/gymora-icon-192.png", type: "image/png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  description: "Gymora ist ein Fitness-Abo für Partner-Studios in der Schweiz: einchecken, trainieren und für jedes gültige Training einen Reward sammeln.",
  metadataBase: new URL(SITE_URL),
  openGraph: { type: "website", locale: "de_CH", siteName: "Gymora", title: "Gymora — ein Fitness-Abo für viele Studios", description: "Einchecken, trainieren und für jedes gültige Training einen Reward sammeln. In Partner-Studios in der Schweiz.", images: [{ url: "/vorschau/start.jpg", width: 1200, height: 630, alt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." }] },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}</body></html>;
}
