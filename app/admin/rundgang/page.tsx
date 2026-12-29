import type { Metadata } from "next";
import { TourEditor } from "@/components/tour/tour-editor";
export const metadata: Metadata = { title: "360°-Rundgang" };
export default function TourEditorPage() { return <TourEditor />; }
