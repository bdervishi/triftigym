import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { memberVatPercent } from "@/lib/camera/vat";
import { BALANCE_VALID_MONTHS, MINIMUM_AGE, OPERATOR, TERMS_DRAFT, TERMS_UPDATED } from "@/lib/legal";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "AGB", description: "Allgemeine Geschäftsbedingungen für Mitglieder von Gymora.", path: "/agb", preview: "start", previewAlt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." });

/** Member terms. Every rule here is what the app does; keep both in step and raise TERMS_VERSION with each change. */
export default function TermsPage() {
  const email = OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <>die Adresse im <Link href="/impressum">Impressum</Link></>;
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section legal-page">
    <p className="sport-kicker">FÜR MITGLIEDER</p>
    <h1>Allgemeine Geschäfts&shy;bedingungen</h1>
    <p className="fine-print">Stand: {TERMS_UPDATED}</p>
    {TERMS_DRAFT && <p className="form-message error" role="note">Entwurf: Dieser Text wird vor dem öffentlichen Start noch rechtlich geprüft.</p>}

    <h2>1. Wer und was</h2>
    <p>Diese Bedingungen gelten zwischen dir als Mitglied und der {OPERATOR.name}{OPERATOR.address && `, ${OPERATOR.address}`} («Gymora», «wir»). Sie regeln das Konto, das Abo, die Check-ins und das Trainingsguthaben. Für Partner-Studios gelten eigene Verträge.</p>
    <p>Mit einem aktiven Abo kannst du in den Partner-Studios trainieren, die in deinem Konto im Gym-Verzeichnis stehen. Die Studios führen ihren Betrieb selbst: Es gelten ihre Öffnungszeiten und ihre Hausordnung. Studios können dazukommen oder wegfallen.</p>

    <h2>2. Konto und Mindestalter</h2>
    <ul>
      <li>Mitglied werden kannst du ab {MINIMUM_AGE} Jahren. Bist du noch nicht 18, brauchst du die Zustimmung deiner gesetzlichen Vertretung, in der Regel deiner Eltern. Wir können einen Nachweis verlangen.</li>
      <li>Deine Angaben müssen stimmen. Konto und Abo sind persönlich, du darfst sie nicht weitergeben.</li>
      <li>Halte dein Passwort geheim und melde uns, wenn jemand anderes dein Konto benutzt.</li>
    </ul>

    <h2>3. Abo abschliessen</h2>
    <p>Preis, Guthaben pro Training, monatliche Obergrenze und Mindestdauer stehen beim Tarif, bevor du bestellst. Alle Preise sind in Schweizer Franken{memberVatPercent() !== null && " und enthalten die Mehrwertsteuer"}. Du wählst einen Tarif, akzeptierst diese Bedingungen und bezahlst bei unserem Zahlungsanbieter Stripe. Der Vertrag kommt zustande, sobald die erste Zahlung bestätigt ist. Danach erhältst du eine E-Mail.</p>

    <h2>4. Bezahlen</h2>
    <ul>
      <li>Das Abo wird jeden Monat im Voraus über das hinterlegte Zahlungsmittel abgebucht.</li>
      <li>Schlägt eine Zahlung fehl, informieren wir dich per E-Mail, und die Abbuchung wird wiederholt. Bis sie klappt, kannst du nicht einchecken.</li>
      <li>Bleiben alle Versuche erfolglos, endet das Abo.</li>
      <li>Deine Rechnungen findest du im Profil unter «Abo verwalten».</li>
    </ul>

    <h2>5. Laufzeit und Kündigung</h2>
    <p>Das Abo läuft einen Monat und verlängert sich jeweils um einen weiteren. Du kannst jederzeit im Profil kündigen, ohne Frist und ohne Grund. Es endet dann mit dem bezahlten Monat; bis dahin trainierst du wie gewohnt und kannst die Kündigung zurücknehmen. Für angebrochene Monate erstatten wir nichts zurück. Das Recht, aus wichtigem Grund sofort zu kündigen, bleibt beiden Seiten.</p>
    <p>Wir können das Abo auf das Ende eines bezahlten Monats kündigen und teilen dir das mindestens 30 Tage vorher per E-Mail mit.</p>

    <h2>6. Check-in und Checkout</h2>
    <ul>
      <li>Beim Kommen und beim Gehen scannst du den QR-Code am Empfang oder tippst den Code darunter ein. Beides machst du selbst und vor Ort.</li>
      <li>Ein Training, das du nicht auscheckst, endet nach 5 Stunden. Dafür gibt es kein Guthaben.</li>
    </ul>

    <h2>7. Trainingsguthaben sammeln</h2>
    <ul>
      <li>Für ein gültiges Training schreiben wir dir das Guthaben deines Tarifs gut. Gültig ist es, wenn du ein- und ausgecheckt und mindestens so lange trainiert hast, wie der Tarif verlangt.</li>
      <li>Guthaben gibt es höchstens einmal pro Kalendertag und bis zur monatlichen Obergrenze deines Tarifs.</li>
      <li>Fällt ein Check-in bei der automatischen Prüfung auf, halten wir das Guthaben zurück, bis eine Person ihn geprüft hat. Du kannst uns dazu deine Sicht schreiben.</li>
    </ul>

    <h2>8. Trainingsguthaben einlösen</h2>
    <ul>
      <li>Wir ziehen dein Guthaben automatisch von der nächsten Monatsrechnung ab, höchstens bis zum Rechnungsbetrag. Der Rest bleibt für den Folgemonat stehen.</li>
      <li>Guthaben ist kein Geld auf einem Konto: Es wird nicht ausbezahlt, nicht verzinst und lässt sich nicht auf andere übertragen.</li>
      <li>Endet dein Abo, bleibt das Guthaben noch {BALANCE_VALID_MONTHS} Monate gültig. Schliesst du in dieser Zeit ein neues Abo ab, ziehen wir es von dessen zweiter und den folgenden Rechnungen ab. Sonst verfällt es.</li>
      <li>Löschst du dein Konto, verfällt das Guthaben sofort. Davor fragen wir dich ausdrücklich.</li>
    </ul>

    <h2>9. Missbrauch</h2>
    <p>Nicht erlaubt ist es, für andere einzuchecken, Codes weiterzugeben oder Check-ins vorzutäuschen. Guthaben, das so entstanden ist, können wir streichen. In schweren Fällen oder bei Wiederholung können wir das Konto sperren und das Abo sofort beenden. Vorher hören wir dich an, ausser es ist Eile nötig.</p>

    <h2>10. Kameras und Kamera-Coach</h2>
    <p>Studios können Kameras einsetzen, die anzeigen, ob ein Gerät frei ist. Diese Anzeige kann falsch oder veraltet sein und gibt dir keinen Anspruch auf ein Gerät. Der Kamera-Coach ist freiwillig. Er zählt Wiederholungen und gibt Hinweise, ersetzt aber weder eine Trainerin oder einen Trainer noch ärztlichen Rat. Was dabei mit Daten passiert, steht im <Link href="/privacy">Datenschutzhinweis</Link>.</p>

    <h2>11. Gesundheit und Haftung</h2>
    <p>Du entscheidest selbst, ob und wie du trainierst. Kläre gesundheitliche Fragen vorher ärztlich ab. Für seine Räume, Geräte und sein Personal ist das jeweilige Studio verantwortlich.</p>
    <p>Wir haften unbeschränkt für Schäden, die wir absichtlich oder grobfahrlässig verursachen, und für Personenschäden. Für leichte Fahrlässigkeit haften wir im Übrigen nicht, soweit das Gesetz dies zulässt.</p>

    <h2>12. Verfügbarkeit</h2>
    <p>Wir halten App und Website möglichst ohne Unterbruch in Betrieb, können das aber nicht garantieren. Verlierst du wegen eines Fehlers bei uns Guthaben, melde dich; wir schreiben es dir gut, wenn sich das Training nachvollziehen lässt.</p>

    <h2>13. Änderungen</h2>
    <p>Ändern wir diese Bedingungen, den Preis oder die Regeln für das Guthaben, teilen wir dir das mindestens 30 Tage vorher per E-Mail mit. Bist du nicht einverstanden, kannst du vorher kündigen; sonst gelten die Änderungen ab dem genannten Datum. Guthaben, das du bis dahin gesammelt hast, behältst du.</p>

    <h2>14. Recht und Gerichtsstand</h2>
    <p>Es gilt Schweizer Recht. Gerichtsstand ist der Sitz der {OPERATOR.name}. Zwingende Gerichtsstände bleiben vorbehalten: Als Konsumentin oder Konsument kannst du auch an deinem Wohnsitz klagen. Ist eine Bestimmung ungültig, gelten die übrigen weiter.</p>

    <h2>Kontakt</h2>
    <p>Fragen zum Abo oder zu diesen Bedingungen: {email}. Weitere Angaben stehen im <Link href="/impressum">Impressum</Link>.</p>
  </main></div>;
}
