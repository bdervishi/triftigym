import type { Metadata } from "next";
import Link from "next/link";
import { Film } from "@/components/marketing/film";
import { SiteHeader } from "@/components/site-header";
import { CostCalculator, ShareLink } from "@/components/waitlist";
import { calculatorSource, waitlistSource } from "@/lib/domain/origin";
import "../warteliste/waitlist.css";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Was kostet dich ein Training wirklich?", description: "Gib deinen Abo-Preis und deine Trainings pro Monat ein und sieh sofort, was dich ein einzelnes Training kostet. Gratis und ohne Anmeldung.", path: "/rechner", preview: "rechner", previewAlt: "Was kostet dich ein Training wirklich?" });

/** Free calculator. Entries that come from here carry the origin with "-rechner", so its share can be measured. */
export default async function CalculatorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const from = waitlistSource((await searchParams).von);
  return <div className="marketing-site"><SiteHeader /><main className="wl"><div className="wl-split wl-calc-page">
    <div><p className="sport-kicker">GRATIS-RECHNER</p><h1>Was kostet dich ein Training wirklich?</h1>
      <p>Ein günstiges Abo wird teuer, wenn du selten gehst. Gib deinen Preis und deine Trainings ein, du siehst das Ergebnis sofort. Ohne Anmeldung, und deine Angaben bleiben auf deinem Gerät.</p></div>
    <CostCalculator source={from} />
    <div><p>Der Rechner gehört zu Gymora, einem Fitness-Abo für mehrere Studios, das wir in Zürich aufbauen. <b>Noch ist kein Studio dabei.</b> Sag uns, welches du dir wünschst.</p>
      <div className="wl-actions"><Link className="button button-lime" href={`/warteliste?von=${calculatorSource(from)}`}>Wunschstudio nennen</Link><ShareLink path="/rechner?von=empfehlung" text="Was kostet dich ein Training wirklich?" /></div></div>
  </div>
    <Film name="woche" title="Ein Abo für deine ganze Woche"><p>So stellen wir uns das vor: morgens beim Büro, abends um die Ecke, am Wochenende am See. Der grüne Faden verbindet alle drei.</p></Film>
  </main></div>;
}
