import type { Metadata } from "next";
import { GymQrDisplay } from "@/components/gym-qr-display";
export const metadata: Metadata = { title: "Check-in-QR-Code" };
export default function GymQrPage() {
  return <div className="portal-content"><section className="portal-intro"><p className="eyebrow">GYMORA / PARTNERPORTAL</p><h2>QR-Check-in</h2><p>Zeige den rotierenden Check-in-Code am Empfang, auf einem Tablet oder Bildschirm.</p></section><GymQrDisplay /></div>;
}
