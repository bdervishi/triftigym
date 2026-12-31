import type { Metadata, Viewport } from "next";
import { CityWalk } from "@/components/city/city-walk";
import { QUARTER } from "@/lib/city/places";
import { quarterWishes } from "@/lib/city/wishes";
import { pageMeta } from "@/lib/site-meta";
import "./stadt.css";

/** Not announced yet: reachable by its address only. No page links to it and search engines are asked to leave it out. */
export const metadata: Metadata = pageMeta({ title: "Lauf durch Zürich", description: "Eine echte Strasse im Kreis 4, zu Fuss oder mit dem Velo, gezeichnet von deinem eigenen Gerät. Schau ins Beispielstudio und nenne dein Wunschstudio.", path: "/stadt", preview: "start", previewAlt: "Gymora", index: false });
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2a2119" };
// The number of wishes is counted at most once an hour, not for every visit.
export const revalidate = 3600;
export default async function CityPage() { return <main><CityWalk wishes={await quarterWishes(QUARTER.code)} /></main>; }
