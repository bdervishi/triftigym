import type { Metadata, Viewport } from "next";
import { CityWalk } from "@/components/city/city-walk";
import { pageMeta } from "@/lib/site-meta";
import "./stadt.css";

/** A trial piece: reachable by its address only. No page links to it and search engines are asked to leave it out. */
export const metadata: Metadata = pageMeta({ title: "Lauf durch Zürich (Probestück)", description: "Eine echte Strasse im Kreis 4 zum Durchlaufen, gezeichnet von deinem eigenen Gerät.", path: "/stadt", preview: "start", previewAlt: "Gymora", index: false });
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2a2119" };
export default function CityPage() { return <main><CityWalk /></main>; }
