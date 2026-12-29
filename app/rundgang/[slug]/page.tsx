import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { TourViewer } from "@/components/tour/tour-viewer";
import { salesOpenPublic } from "@/lib/sales";
import { DEMO_TOUR_SLUG } from "@/lib/tour/demo";
import { pageMeta } from "@/lib/site-meta";
import { loadTour } from "@/lib/tour/load";

// The links to the pictures run out, so the page is built for every visit.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
const load = cache(loadTour);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) return { title: "Rundgang nicht gefunden" };
  const { tour, draft } = found, title = `360°-Rundgang: ${tour.name}`, description = `Schau dich im Studio um: ${tour.scenes.map(scene => scene.title).join(", ")}.`;
  return pageMeta({ title, description, path: `/rundgang/${tour.slug}`, preview: "rundgang", previewAlt: "Schau dich im Studio um, 360 Grad", index: !draft && tour.slug !== DEMO_TOUR_SLUG });
}

export default async function TourPage({ params }: Props) {
  const [found, open] = await Promise.all([params.then(({ slug }) => load(slug)), salesOpenPublic()]);
  if (!found) notFound();
  return <TourViewer {...found} example={found.tour.slug === DEMO_TOUR_SLUG} action={open ? { href: "/registrieren", label: "Abo starten" } : { href: "/warteliste?von=rundgang", label: "Auf die Warteliste" }} />;
}
