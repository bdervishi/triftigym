import type { Metadata } from "next";
import "./globals.css";
import "./marketing.css";
import "./portal-enhancements.css";
import "./live-floor-setup.css";
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./portal-ui.css";

export const metadata: Metadata = {
  title: { default: "Gymora — Train. Earn. Repeat.", template: "%s — Gymora" },
  icons: { icon: [{ url: "/branding/gymora-icon.svg", type: "image/svg+xml", sizes: "any" }] },
  description: "Gymora Coach: der digitale Trainingsbegleiter für Fitnessstudios und Mitglieder.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  openGraph: { type: "website", siteName: "Gymora", title: "Gymora — Train. Earn. Repeat.", description: "The membership that pays you back." },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="de"><body>{children}</body></html>;
}
