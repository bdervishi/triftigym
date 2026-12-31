import { ArrowRight } from "lucide-react";
import { MIN_WISHES, PLACES, QUARTER } from "@/lib/city/places";

/** Everything the street shows, as plain text. Works without 3D. */
export function CityList({ to, wishes, target }: { to: (path: string) => string; wishes: number | null; target?: string }) {
  return <section className="st-list" aria-labelledby="st-list-title">
    <h2 id="st-list-title">Studios in dieser Strasse</h2>
    <p><b>Noch ist kein Studio dabei.</b> Gymora wird ein Fitness-Abo für mehrere Studios in Zürich. Hier siehst du, wie ein Studio aussehen kann, und sagst uns, welches fehlt.</p>
    <ul>
      {PLACES.map(place => <li key={place.id}><h3>{place.name} <small>{place.tag}</small></h3><p>{place.text}</p><a className="button" href={to(place.door)} target={target}>Rundgang starten <ArrowRight size={18} aria-hidden="true" /></a></li>)}
      <li><h3>Dein Wunschstudio</h3><p>{wishes !== null && wishes >= MIN_WISHES ? `${wishes} Leute wünschen sich im ${QUARTER.name} ein Studio. Welches wünschst du dir?` : `Welches Studio im ${QUARTER.name} sollen wir zuerst anfragen?`}</p><a className="button button-lime" href={to("/warteliste")} target={target}>Wunschstudio nennen <ArrowRight size={18} aria-hidden="true" /></a></li>
    </ul>
    <nav aria-label="Rechtliches"><a href={to("/agb")} target={target}>AGB</a><a href={to("/privacy")} target={target}>Datenschutz</a><a href={to("/impressum")} target={target}>Impressum</a></nav>
  </section>;
}
