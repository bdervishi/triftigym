import type { Metadata } from "next";
import QRCode from "qrcode";
import { SiteHeader } from "@/components/site-header";
import { StudioGuide } from "@/components/studio-guide";
import { OPERATOR } from "@/lib/legal";
import "./guide.css";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Anleitung für Partner-Studios", description: "Gymora im Studio einrichten: von der Bewerbung bis zum ersten Check-in, Schritt für Schritt zum Abhaken und Ausprobieren.", path: "/partners/anleitung", preview: "partner", previewAlt: "Dein Studio im Gymora-Netz. Empfang eines erfundenen Beispielstudios." });

/** Public, no login needed: studios open it on the reception tablet as well as at home. */
export default async function StudioGuidePage() {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "https://www.gymora.ch").replace(/\/+$/, "");
  // The code in the trial run only leads back here, never to a check-in.
  const demoQr = await QRCode.toString(`${base}/partners/anleitung`, { type: "svg", margin: 1, color: { dark: "#141b17", light: "#ffffff" } });
  return <div className="marketing-site"><SiteHeader /><main className="sg">
    <header className="sg-hero"><p className="sport-kicker">ANLEITUNG FÜR PARTNER-STUDIOS</p><h1>Gymora im Studio einrichten</h1><p>Fünf Schritte zum Abhaken, ein Probelauf zum Durchklicken und Hilfe für den Empfang. Sie brauchen ein Tablet mit Internet und einen Platz mit Stromanschluss.</p></header>
    <StudioGuide demoQr={demoQr} email={OPERATOR.email ?? "info@gymora.ch"} />
  </main></div>;
}
