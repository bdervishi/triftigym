import type { Metadata, Viewport } from "next";
import { CityWalk } from "@/components/city/city-walk";
import { QUARTER } from "@/lib/city/places";
import { quarterWishes } from "@/lib/city/wishes";
import { pageMeta } from "@/lib/site-meta";
import "./stadt.css";
import "./fadenjagd.css";

export const metadata: Metadata = pageMeta({ title: "Lauf durch Zürich", description: "Eine echte Strasse im Kreis 4, zu Fuss oder mit dem Velo, gezeichnet von deinem eigenen Gerät. Spiel die Fadenjagd, schau ins Beispielstudio und nenne dein Wunschstudio.", path: "/stadt", preview: "stadt", previewAlt: "Eine Strasse in Zürich in der Abendsonne, ein grüner Faden führt zu einem erfundenen Beispielstudio" });
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2a2119" };
// The number of wishes is counted at most once an hour, not for every visit.
export const revalidate = 3600;
export default async function CityPage() { return <main><CityWalk wishes={await quarterWishes(QUARTER.code)} /></main>; }
