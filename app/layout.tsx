import type { Metadata } from "next";
import "./globals.css";
import "./marketing.css";
import "./portal-enhancements.css";
import "./live-floor-setup.css";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./portal-ui.css";
import "./cockpit.css";

export const metadata: Metadata = {
  title: { default: "Gymora — ein Fitness-Abo für viele Studios", template: "%s — Gymora" },
  icons: { icon: [{ url: "/branding/gymora-icon.svg", type: "image/svg+xml", sizes: "any" }] },
  description: "Gymora ist ein Fitness-Abo für Partner-Studios in der Schweiz: einchecken, trainieren und für jedes gültige Training einen Reward sammeln.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  openGraph: { type: "website", locale: "de_CH", siteName: "Gymora", title: "Gymora — ein Fitness-Abo für viele Studios", description: "Einchecken, trainieren und für jedes gültige Training einen Reward sammeln. In Partner-Studios in der Schweiz." },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}</body></html>;
}
