import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { formatDate } from "@/lib/portal/format";
import { DELETE_CONFIRMATION } from "@/lib/account";
import { OPERATOR } from "@/lib/legal";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Konto löschen", description: "So löschst du dein Gymora-Konto und diese Daten werden dabei gelöscht.", path: "/konto-loeschen", preview: "start", previewAlt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." });

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** Public page (no login needed): how to delete a Gymora account. Linked in Google Play and the App Store. */
export default async function AccountDeletionPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const deleted = one(params.geloescht) === "1";
  const until = /^\d{4}-\d{2}-\d{2}$/.test(one(params.abo_bis)) ? one(params.abo_bis) : "";

  return <div className="marketing-site"><SiteHeader /><main className="editorial-section legal-page">
    <p className="sport-kicker">GYMORA-KONTO</p>
    <h1>Konto löschen</h1>
    {deleted && <p className="form-message" role="status"><b>Dein Konto ist gelöscht.</b> Du bist abgemeldet und kannst dich mit dieser E-Mail-Adresse nicht mehr anmelden.{until && ` Dein Abo läuft noch bis ${formatDate(until)} und wird nicht verlängert.`}</p>}
    <p>Mitglieder können ihr Gymora-Konto jederzeit selbst löschen, in der Gymora-App oder im Browser. Das lässt sich nicht rückgängig machen.</p>

    <h2>So geht’s</h2>
    <ol>
      <li><Link href="/login">Melde dich bei Gymora an</Link>, in der App oder im Browser.</li>
      <li>Öffne dein <Link href="/member/profile#konto-loeschen">Profil</Link> und scrolle zu «Konto löschen».</li>
      <li>Lies, was gelöscht wird, bestätige ein allfälliges Guthaben und tippe {DELETE_CONFIRMATION} ein.</li>
      <li>Tippe auf «Konto endgültig löschen». Die Löschung passiert sofort.</li>
    </ol>

    <h2>Was gelöscht wird</h2>
    <ul>
      <li>Name, E-Mail-Adresse, Profilbild und das Login</li>
      <li>Einwilligungen für den Kamera-Coach und den Trainings-Export, samt Kamera-Coach-Sitzungen</li>
      <li>die Verbindung zu Strava mit allen dafür gespeicherten Strava-Daten</li>
      <li>Mitteilungen und Trainingsserien</li>
      <li>Standortangaben aus Check-ins</li>
    </ul>

    <h2>Was ohne Name und E-Mail aufbewahrt wird</h2>
    <p>Abo, Zahlungen, Trainingszeiten, Rewards und Guthabenbuchungen bleiben ohne Name und E-Mail-Adresse gespeichert, soweit Trifti sie für die Buchhaltung, die Abrechnung mit den Studios und gesetzliche Aufbewahrungspflichten braucht. Mit deinem Namen oder deiner E-Mail-Adresse sind sie danach nicht mehr verknüpft. Zahlungen über Stripe bewahrt Stripe zusätzlich nach seinen eigenen gesetzlichen Pflichten auf.</p>

    <h2>Abo und Guthaben</h2>
    <p>Ein laufendes Abo wird nicht mehr verlängert und endet mit der bezahlten Periode. Nutzen lässt es sich nach der Löschung nicht mehr. Ein offenes Guthaben verfällt mit der Löschung; davor fragt Gymora ausdrücklich nach. Ein laufendes Training endet ohne Reward.</p>

    <h2>Daten in anderen Apps</h2>
    <p>Trainings, die Gymora schon in Apple Health, Health Connect oder Strava eingetragen hat, gehören dir und bleiben dort, bis du sie in der jeweiligen App löschst.</p>

    <h2>Kein Zugang mehr?</h2>
    <p>Wenn du dich nicht mehr anmelden kannst oder ein Studio- oder Admin-Konto hast, schreib an {OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <>die Adresse im <Link href="/privacy">Datenschutzhinweis</Link></>}. Gymora löscht das Konto, sobald klar ist, dass es wirklich deines ist. Was mit deinen Daten passiert, steht im <Link href="/privacy">Datenschutzhinweis</Link>.</p>
  </main></div>;
}
