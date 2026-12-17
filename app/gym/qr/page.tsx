import type { Metadata } from "next";
import { GymQrDisplay } from "@/components/gym-qr-display";
export const metadata: Metadata = { title: "Check-in-QR-Code" };
export default function GymQrPage() { return <GymQrDisplay />; }
