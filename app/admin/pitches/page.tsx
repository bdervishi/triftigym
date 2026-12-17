import type { Metadata } from "next";
import { PitchDeckLibrary } from "@/components/pitch-deck-library";
export const metadata: Metadata = { title: "Pitches" };
export default function AdminPitchesPage() { return <PitchDeckLibrary />; }
