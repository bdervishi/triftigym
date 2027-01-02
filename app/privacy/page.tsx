import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { BALANCE_VALID_MONTHS, OPERATOR, PRIVACY_UPDATED, operatorComplete } from "@/lib/legal";
import { pageMeta } from "@/lib/site-meta";

export const metadata: Metadata = pageMeta({ title: "Datenschutz", description: "Wie Gymora und die Trifti GmbH Personendaten bearbeiten.", path: "/privacy", preview: "start", previewAlt: "Ein Abo für viele Studios. Guthaben für jedes gültige Training." });

const Missing = ({ children }: { children: string }) => <mark className="legal-missing">[{children}]</mark>;

const PROCESSORS: { name: string; role: string; where: string }[] = [
  { name: "Supabase Inc.", role: "Datenbank, Login, Dateiablage", where: `Daten gespeichert in ${OPERATOR.dataRegion}; Unternehmen in den USA` },
  { name: "Vercel Inc.", role: "Hosting der Website und der App-Inhalte, Serverfunktionen", where: `Serverfunktionen in ${OPERATOR.serverRegion}; Auslieferung über ein weltweites Netz; Unternehmen in den USA` },
  { name: "Stripe Payments Europe, Ltd., mit Stripe, Inc.", role: "Zahlungen für Mitgliedschaften und Kamera-Pakete", where: "Irland und USA" },
  { name: "Brevo (Sendinblue SAS)", role: "E-Mails zum Abo an Mitglieder, zur Warteliste an Interessierte, zu Bewerbungen und Kamera-Störungen an Studios", where: "Frankreich" },
];

/** Privacy notice for the website, the member app (iPhone, Android) and the studio portal. */
export default function PrivacyPage() {
  const email = OPERATOR.email ? <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <Missing>E-Mail-Adresse für Datenschutz</Missing>;
  return <div className="marketing-site"><SiteHeader /><main className="editorial-section legal-page">
    <p className="sport-kicker">DATENSCHUTZ</p>
    <h1>Datenschutzhinweis</h1>
    <p className="fine-print">Stand: {PRIVACY_UPDATED}</p>
    {!operatorComplete() && <p className="form-message error" role="note">Entwurf: Die Angaben in eckigen Klammern ergänzt die Trifti GmbH vor dem öffentlichen Start.</p>}
    <p>Dieser Hinweis erklärt, welche Personendaten wir bei Gymora bearbeiten, wozu, wem wir sie bekanntgeben und welche Rechte Sie haben. Er gilt für die Website, die Gymora-App für iPhone und Android und die Portale für Partner-Studios. Massgebend ist das Schweizer Datenschutzgesetz (DSG); für Personen in der EU gilt zusätzlich die Datenschutz-Grundverordnung (DSGVO).</p>

    <h2>Verantwortlich</h2>
    <p>{OPERATOR.name}<br />{OPERATOR.address ?? <Missing>Anschrift laut Handelsregister</Missing>}<br />E-Mail: {email}</p>
    <p>An diese Adresse richten Sie Fragen zum Datenschutz und Anfragen nach Auskunft, Berichtigung oder Löschung.</p>

    <h2>Website und App</h2>
    <p>Beim Aufruf der Website oder der App verarbeitet unser Hosting-Anbieter Vercel technisch nötige Daten: IP-Adresse, Zeitpunkt, aufgerufene Seite, Browser und Betriebssystem. Das dient dem sicheren Betrieb und der Fehlersuche. Wir setzen keine Werbe- oder Analyse-Tracker ein und erstellen keine Nutzungsprofile.</p>
    <p>Cookies verwenden wir nur für das Login: Ein Cookie hält die Anmeldung fest, solange sie gilt. In der App liegt die Anmeldung im Speicher der App. Tippst du bei der Studio-Anmeldung einen Studionamen ein, bleibt er bis zum Einreichen in deinem Browser gespeichert, damit du ihn nicht zweimal eingeben musst.</p>

    <h2>Warteliste, Rechner, Spiel und Stadt</h2>
    <p><b>Warteliste.</b> Wer sich einträgt, gibt E-Mail-Adresse, Postleitzahl und freiwillig ein Wunschstudio an. Wir speichern dazu, über welchen unserer Links der Eintrag kam, den Zeitpunkt von Eintrag und Bestätigung und die Fassung der Einwilligung. Der Eintrag zählt erst, wenn er über den Link in der E-Mail bestätigt wurde. Wir nutzen die Angaben, um über den Start von Gymora zu informieren und um zu entscheiden, welche Studios wir ansprechen; Studios nennen wir nur Anzahlen, keine Namen oder Adressen. Jede E-Mail zum Start enthält einen Link zum Abmelden, der den Eintrag löscht. Gegen Missbrauch des Formulars speichern wir für höchstens zwei Tage einen verschlüsselten Prüfwert der IP-Adresse, der jeden Tag wechselt.</p>
    <p><b>Rechner.</b> Was Sie im Rechner eingeben, bleibt auf Ihrem Gerät. Wir zählen nur, wie oft er pro Tag und Link benutzt wird, ohne Angaben zur Person. Ebenso zählen wir, wie oft die Warteliste pro Tag und Link geöffnet oder ihr Formular im Spiel angetippt wird.</p>
    <p><b>Rätsel des Tages.</b> Das Spiel läuft auf Ihrem Gerät. Spielstand, Zeiten und benutzte Tipps speichert Ihr Browser nur dort; wir erhalten sie nicht. Sie löschen sie, indem Sie die Websitedaten von gymora.ch im Browser entfernen. Haben Sie sich auf diesem Gerät für die Warteliste eingetragen, merkt sich der Browser auch das, damit das Spiel nicht jeden Tag danach fragt. Wer sein Ergebnis teilt, gibt Rätselnummer und Zeit im Link weiter.</p>
    <p><b>Lauf durch Zürich.</b> Die Strasse zeichnet Ihr Gerät selbst. Wohin Sie laufen, bleibt auf Ihrem Gerät; wir speichern und zählen davon nichts. Beim Spiel «Fadenjagd» merkt sich Ihr Browser Ihren Rekord und ob der Ton aus ist; wir erhalten beides nicht. Ab fünf bestätigten Einträgen der Warteliste zeigen wir dort, wie viele Leute sich in diesem Quartier ein Studio wünschen, ohne weitere Angaben.</p>

    <h2>Konto und Login</h2>
    <p>Für ein Konto speichern wir Name, E-Mail-Adresse, das Passwort (nur als verschlüsselter Prüfwert), die Rolle (Mitglied, Studio-Team, Admin), die Spracheinstellung und Zeitpunkte der Anmeldung. E-Mails zur Bestätigung der Adresse und Einladungen ins Studio-Team verschickt Supabase in unserem Auftrag. Zweck ist die Bereitstellung des Kontos und der Vertrag mit Ihnen.</p>

    <h2>Mitgliedschaft und Zahlung</h2>
    <p>Wir speichern Tarif, Abo-Status, Laufzeit und die Kundennummer bei Stripe. Kartendaten geben Sie direkt bei Stripe ein; wir erhalten sie nicht. Stripe meldet uns Zahlungen, Verlängerungen und Kündigungen. Beim Abschluss halten wir fest, welche Fassung der <Link href="/agb">AGB</Link> Sie akzeptiert haben und ob Sie volljährig sind oder mit Zustimmung der gesetzlichen Vertretung bestellen; diese Angaben liegen bei Stripe. Zum Beginn, zu einer fehlgeschlagenen Zahlung, zur Kündigung und zum Ende des Abos schicken wir eine E-Mail. Zweck ist die Abwicklung des Vertrags und die Buchhaltung.</p>

    <h2>Check-ins, Rewards und Guthaben</h2>
    <p>Beim Check-in scannen Mitglieder einen QR-Code im Studio, der jede Minute wechselt, oder tippen den Kurzcode darunter ein. Falsche Kurzcodes zählen wir pro Mitglied mit Zeitpunkt, damit sich Codes nicht erraten lassen. Wir speichern Studio, Standort, Beginn, Ende und Dauer des Trainings, die daraus berechneten Rewards, die Buchungen im Wallet mit den Abzügen von der Abo-Rechnung und Trainingsserien. Den Betrag des Abzugs übermitteln wir an Stripe, damit er auf der Rechnung steht. Den Gerätestandort erheben wir nicht. Das Studio sieht die Besuche an seinen Standorten mit Zeit und Dauer, aber weder Namen noch E-Mail-Adressen der Mitglieder. Mitteilungen, die wir Mitgliedern in der App anzeigen, speichern wir im Konto.</p>
    <p>Um Missbrauch zu verhindern, prüfen wir Check-ins automatisch, etwa ob ein Training die Mindestdauer des Tarifs erreicht. Ist das nicht der Fall oder ist ein Check-in auffällig, wird der Reward zurückgehalten und als Prüffall festgehalten. Sie können verlangen, dass eine Person von Gymora einen solchen Entscheid prüft, und Ihren Standpunkt darlegen.</p>

    <h2>Geräte-Auslastung im Studio (Live Floor)</h2>
    <p>Partner-Studios können Kameras einsetzen, die anzeigen, ob ein Gerät frei oder belegt ist. Die Bilder werden auf einem Rechner im Studio ausgewertet und weder gespeichert noch an Gymora übertragen. Gymora erhält nur den Status pro Gerät (frei, belegt, wird frei) mit Zeitpunkt, keine Bilder und keine Angaben zu Personen. Daraus entstehen Auslastungsstatistiken pro Gerät. Das Studio weist vor Ort mit einem Schild auf die Kameras hin; Gymora stellt dafür eine Vorlage bereit.</p>

    <h2>Kamera-Coach (freiwillig)</h2>
    <p>Mitglieder können mit einer ausdrücklichen Einwilligung Wiederholungen zählen lassen. Ausgewertet wird nur während eines selbst gestarteten Satzes und nur im Bereich des gewählten Geräts; der Rechner im Studio erfährt dabei nicht, wer trainiert. Gespeichert werden Übung, Gerät, Beginn und Ende, Anzahl Wiederholungen und Hinweise zur Ausführung, keine Bilder und keine Körperpunkte. Die Sätze sieht nur das Mitglied (und Gymora für den Support), nicht das Studio. Steht eine andere Person im Bereich des Geräts, kann sie mitgezählt werden. Ein Widerruf in der App löscht den Verlauf.</p>

    <h2>Trainings-Export an Apple Health und Health Connect</h2>
    <p>Mitglieder können im Profil erlauben, dass die Gymora-App ihre abgeschlossenen Trainings (Studio, Ort, Beginn, Ende, Dauer) in Apple Health oder Health Connect auf ihrem eigenen Gerät einträgt. Wer den Kamera-Coach nutzt, bei dem kommen die Sätze während des Trainings dazu: Übung, Anzahl Wiederholungen, Beginn und Ende jedes Satzes. Formhinweise werden nicht übertragen. Gespeichert wird bei Gymora nur die Einwilligung mit Zeitpunkt. Gymora liest keine Daten aus Apple Health oder Health Connect und gibt die eingetragenen Trainings nicht an Dritte weiter. Die Einwilligung lässt sich jederzeit im Profil widerrufen; bereits eingetragene Trainings löscht das Mitglied in der jeweiligen Health-App.</p>

    <h2>Trainings-Export an Strava</h2>
    <p>Mitglieder können im Profil ihr eigenes Strava-Konto verbinden. Danach legt Gymora für jedes ab dann abgeschlossene Training eine Aktivität in diesem Strava-Konto an: Titel, Studio und Ort, Beginn und Dauer, beim Kamera-Coach zusätzlich Übung und Wiederholungen pro Satz. Formhinweise, Puls oder Kalorien werden nicht übertragen. Strava ist ein eigenständiger Dienst (Strava, Inc., USA); was im Strava-Konto steht, unterliegt der Datenschutzerklärung von Strava. Gymora speichert dafür nur die Strava-Konto-ID, die verschlüsselten Zugangsschlüssel, die Einwilligung mit Zeitpunkt und welche Trainings übertragen wurden, und liest keine Aktivitäten aus Strava. Die Verbindung lässt sich jederzeit im Profil oder in Strava trennen; Gymora löscht dann sofort alle gespeicherten Strava-Daten zum Mitglied und bestätigt das im Profil. Bereits übertragene Trainings löscht das Mitglied in Strava. Strava kann Nutzungsdaten zur Verwendung seiner Schnittstelle erheben und verwenden.</p>

    <h2>Partner-Studios</h2>
    <p><b>Partneranfragen.</b> Über das Formular für Partner speichern wir Name des Studios, Kontaktperson, E-Mail, Telefon, Ort, Angebotsart und die Nachricht, um die Anfrage zu bearbeiten. Die Daten sind nicht öffentlich und nur für Gymora-Admins sichtbar.</p>
    <p><b>Studio-Konten.</b> Für Inhaber und Team-Mitglieder eines Studios speichern wir Name, E-Mail-Adresse und die Rolle im Studio. Das Team desselben Studios sieht Name und E-Mail im Bereich «Team & Zugänge».</p>
    <p><b>360°-Rundgang.</b> Studios können Rundum-Fotos ihrer Räume veröffentlichen. Auf den Fotos dürfen keine Personen erkennbar sein. Ort und Zeit aus der Kameradatei werden vor dem Hochladen entfernt. Beim Ansehen lädt dein Gerät die Bilder von unserem Speicher bei Supabase.</p>
    <p><b>Kamera-Paket.</b> Für eine Anfrage speichern wir die Angaben zur Fläche und zur Kontaktperson sowie bis zu zehn Fotos der Trainingsfläche. Die Fotos sehen nur Gymora und der zugeteilte Installationspartner; sie werden gelöscht, sobald der Auftrag live geht oder storniert wird. Der Installationspartner erhält für zugeteilte Aufträge Adresse, Kontakt und Termine. Bei der Abnahme unterschreibt der Studio-Inhaber mit seinem Namen. Für die Monatsgebühr erhebt Stripe die Rechnungsadresse. Fällt eine Kamera aus, informieren wir die Studio-Inhaber per E-Mail.</p>
    <p><b>Akquise.</b> Um Studios eine Partnerschaft anzubieten, erfassen wir geschäftliche Kontaktangaben aus öffentlichen Quellen (Name und Ort des Studios, Kontaktperson, geschäftliche E-Mail und Telefonnummer, Website, Fundstelle) und den Stand der Gespräche. Wer keinen Kontakt wünscht, teilt uns das mit; wir vermerken das und melden uns nicht mehr.</p>

    <h2>Konto löschen</h2>
    <p>Mitglieder können ihr Konto jederzeit selbst im Profil löschen, in der App oder im Browser; die Anleitung steht unter <Link href="/konto-loeschen">Konto löschen</Link>. Gelöscht werden sofort Name, E-Mail-Adresse, Profilbild und Login, die Einwilligungen für Kamera-Coach und Trainings-Export samt Kamera-Coach-Sitzungen, die Strava-Verbindung mit allen Strava-Daten, Mitteilungen, Trainingsserien und Standortangaben aus Check-ins. Abo, Zahlungen, Trainingszeiten, Rewards und Guthabenbuchungen bleiben ohne Name und E-Mail-Adresse gespeichert, soweit sie für Buchhaltung, Abrechnung mit den Studios und gesetzliche Aufbewahrungspflichten nötig sind. Ein laufendes Abo wird nicht verlängert und endet mit der bezahlten Periode; ein offenes Guthaben verfällt nach ausdrücklicher Bestätigung. Besteht das Konto nach dem Ende des Abos weiter, verfällt das Guthaben nach {BALANCE_VALID_MONTHS} Monaten. Konten von Studio-Inhabern, Studio-Teams und Admins löscht Gymora auf Anfrage an {email}.</p>

    <h2>Systemprotokoll und Sicherheit</h2>
    <p>Sicherheitsrelevante Vorgänge (etwa Rollenwechsel, Freigaben, Kontolöschungen) halten wir in einem Systemprotokoll fest. Alle Verbindungen sind verschlüsselt (HTTPS). Der Zugriff auf Daten ist nach Rollen beschränkt: Mitglieder sehen nur ihre eigenen Daten, Studios nur ihre Standorte. Zugangsschlüssel für Strava speichern wir zusätzlich verschlüsselt.</p>

    <h2>Rechtsgrundlagen (für Personen in der EU)</h2>
    <p>Wir bearbeiten Daten zur Erfüllung des Vertrags (Konto, Mitgliedschaft, Check-ins, Rewards, Kamera-Paket), mit Einwilligung (Warteliste, Kamera-Coach, Trainings-Export, Strava), zur Erfüllung gesetzlicher Pflichten (Buchhaltung) und aus berechtigtem Interesse (sicherer Betrieb, Missbrauchsprävention, Akquise von Partner-Studios). Eine Einwilligung lässt sich jederzeit mit Wirkung für die Zukunft widerrufen.</p>

    <h2>Empfänger und Auftragsbearbeiter</h2>
    <p>Wir verkaufen keine Personendaten und geben sie nicht für Werbung weiter. Folgende Dienstleister bearbeiten Daten in unserem Auftrag:</p>
    <div className="legal-table" role="region" aria-label="Dienstleister" tabIndex={0}><table><thead><tr><th>Dienstleister</th><th>Aufgabe</th><th>Ort</th></tr></thead>
      <tbody>{PROCESSORS.map(p => <tr key={p.name}><td>{p.name}</td><td>{p.role}</td><td>{p.where}</td></tr>)}</tbody></table></div>
    <p>Daten erhalten ausserdem: Partner-Studios (Besuche ohne Namen, siehe oben), der zugeteilte Installationspartner (nur für Kamera-Aufträge), Strava (nur auf Wunsch des Mitglieds) sowie Apple Health oder Health Connect auf dem eigenen Gerät (nur mit Einwilligung).</p>

    <h2>Bekanntgabe ins Ausland</h2>
    <p>Die Datenbank liegt in der Schweiz, die Serverfunktionen laufen in der EU. Einige Dienstleister sind Unternehmen in den USA oder setzen dort Unterauftragnehmer ein, sodass ein Zugriff aus den USA möglich ist. Die USA haben aus Sicht der Schweiz kein allgemein angemessenes Datenschutzniveau. Wir stützen solche Bekanntgaben auf die Zertifizierung des Dienstleisters nach dem Swiss-U.S. Data Privacy Framework, soweit vorhanden, sonst auf die von der Schweiz anerkannten Standardvertragsklauseln der EU-Kommission. Die Länder der EU gelten als angemessen.</p>

    <h2>Aufbewahrung und Löschung</h2>
    <ul>
      <li><b>Konto:</b> solange es besteht. Mitglieder löschen es jederzeit selbst (siehe oben).</li>
      <li><b>Warteliste:</b> bis zur Abmeldung; unbestätigte Einträge 14 Tage.</li>
      <li><b>Buchhaltung:</b> Abo, Zahlungen, Trainingszeiten, Rewards und Guthabenbuchungen bewahren wir nach einer Kontolöschung ohne Name und E-Mail-Adresse auf, soweit das Gesetz es verlangt (Geschäftsbücher und Buchungsbelege 10 Jahre, Art. 958f OR).</li>
      <li><b>Einwilligungen:</b> Kamera-Coach-Verlauf, Export-Einwilligungen und Strava-Daten bis zum Widerruf oder zur Kontolöschung.</li>
      <li><b>Fotos für das Kamera-Paket:</b> bis der Auftrag live geht oder storniert wird.</li>
      <li><b>Partneranfragen und Akquise:</b> solange sie für eine mögliche Partnerschaft nötig sind; bei Widerspruch bleibt nur der Vermerk, nicht mehr zu kontaktieren.</li>
      <li><b>Server-Logs:</b> nach den Fristen des Hosting-Anbieters.</li>
    </ul>

    <h2>Ihre Rechte</h2>
    <p>Sie können Auskunft über Ihre Daten verlangen, falsche Daten berichtigen und Daten löschen lassen, soweit keine Aufbewahrungspflicht entgegensteht. Sie können Ihre Daten in einem gängigen Format herausverlangen, einer Bearbeitung widersprechen und Einwilligungen widerrufen. Schreiben Sie dafür an {email}; wir können einen Nachweis Ihrer Identität verlangen. Sie können sich zudem beim Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB) beschweren, Personen in der EU bei der Aufsichtsbehörde ihres Landes.</p>

    <h2>Änderungen</h2>
    <p>Wir passen diesen Hinweis an, wenn sich die App oder die Dienstleister ändern. Es gilt die Fassung auf dieser Seite mit dem Stand oben.</p>
  </main></div>;
}
