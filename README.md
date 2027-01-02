# Gymora — Reverse Gym Membership Platform

Next.js + Supabase, betrieben von Trifti GmbH. Die vollständige Abnahmeliste steht in [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md). Die Anwendung ist noch nicht vollständig produktionsreif.

## Lokal starten

```sh
npm install
npm run dev -- --port 3001
```

Variablen anhand von `.env.example` lokal in `.env.local` konfigurieren. Keine Geheimnisse committen. `NEXT_PUBLIC_DEMO_MODE=false` verwenden. Alle Portale benötigen ein echtes Supabase-Konto; Adminrechte werden serverseitig geprüft. Die Admin-Vorführung enthält ausdrücklich fiktive Daten und ersetzt keine Live-Funktionen.

## Datenbank

Die Dateien in `supabase/tests` laufen nur in der Wegwerf-Datenbank von `scripts/test-sql.sh`. In Supabase brechen sie sofort ab, ohne etwas zu ändern.

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Vor dem Push Projektzuordnung prüfen. Niemals einen Reset oder das Entwicklungsskript `supabase/seed.sql` auf der produktiven Datenbank ausführen. Der Seed enthält öffentlich bekannte Testpasswörter und ist nur für wegwerfbare lokale Entwicklungsdatenbanken geeignet.

## Aktuelle Verwaltungsfunktionen

- Admin → Gyms → Live-Daten: Gym-Wizard, atomare Speicherung mit Hauptstandort und Audit, Status „In Prüfung“.
- Admin → Members → Live-Daten: Einladungs-Wizard. Benötigt `SUPABASE_SERVICE_ROLE_KEY` ausschliesslich serverseitig. Rückkehradresse `/auth/invite` in Supabase erlauben; E-Mail-Zustellung und vollständigen Einladungsablauf vor Freigabe testen.
- Admin → Memberships → Live-Daten: Tarife erstellen/bearbeiten. Laufende Trainings behalten ihre gespeicherte Mindestdauer. Änderungen betreffen künftige Check-ins bestehender Mitglieder; Tarifdeaktivierung stoppt nur neue Buchungen, bestehende Mitglieder checken weiter ein (Migration `0037_inactive_plans.sql`, Test `supabase/tests/inactive_plans_rollback.sql`). Verknüpfte Stripe-Preise nicht hier umstellen.
- Mitglied → Profil: eigenen Namen und Kontosprache bearbeiten.
- Admin → Memberships → Live-Daten: Tarif mit einem monatlichen Stripe-Preis verknüpfen (`price_…`). Der Preis wird bei Stripe geprüft (aktiv, monatlich, gleicher Betrag, gleiche Währung). Erst verknüpfte, aktive Tarife sind für Mitglieder buchbar; eine Verknüpfung wird hier nicht mehr geändert.
- Mitglied → Home: Tarifwahl und Abo-Abschluss über Stripe Checkout. Die Mitgliedschaft wird erst durch den Stripe-Webhook aktiv. Ein zweites Abo bei laufender Mitgliedschaft wird abgewiesen; ein neues Bezahlfenster schliesst das vorherige, und ein Fenster läuft nach einer Stunde ab. Belastet Stripe trotzdem ein Abo, das hier zu keiner Mitgliedschaft gehört, zeigt die Admin-Übersicht einen Hinweis (Migration `0038_billing_safety.sql`, Test `supabase/tests/billing_safety_rollback.sql`).
- Gym → QR-Check-in: rotierender Check-in-Code pro Standort für Empfang, Tablet oder Bildschirm (Vollbild). Neuer Code jede Minute, gültig drei Minuten; der vorherige Code bleibt nach einer Rotation höchstens 60 Sekunden gültig. Nur freigegebene Gyms mit aktivem Standort. Ohne Verbindung verschwindet ein abgelaufener Code von der Anzeige. Der Bildschirm bleibt an (Wake Lock, falls der Browser es kann), und nach einem Neustart läuft die Anzeige auf diesem Gerät von selbst weiter, bis jemand «Beenden» drückt.
- Aufräumen: Migration `0039_studio_upkeep.sql` (Test: `supabase/tests/studio_upkeep_rollback.sql`) lässt den Zeitgeber alle 5 Minuten vergessene Check-ins nach 5 Stunden ablaufen und einen Tag alte QR-Codes löschen.
- Mitglied → Aktivität: Der QR-Code öffnet `/member/activity?code=…` und setzt den Code ein; nach einem Login führt die Anmeldung dorthin zurück. Ein In-App-Kamerascanner ist nicht nötig (Handykamera).
- Auschecken nur mit dem aktuellen QR-Code desselben Standorts (Nachweis der Anwesenheit). Ist ein Training offen, beendet derselbe Scan es. Unter der Mindestdauer verfällt der Reward ohne Prüffall; ein späteres gültiges Training am selben Tag zählt. Ein weiteres Training nach einem belohnten ist erlaubt, bringt aber keinen Reward und seit Migration `0041_review_cases.sql` (Test: `supabase/tests/review_cases_rollback.sql`) auch keinen Prüffall. Andere Prüffälle schliesst ein Admin unter Admin → Prüffälle. Während ein Training läuft, ist kein zweiter Check-in möglich.
- Nicht beendete Trainings enden nach 5 Stunden ohne Reward. Das geschieht beim nächsten Check-in oder Checkout des Mitglieds. Optional räumt ein geplanter Job alle auf (Supabase → Integrations → Cron, Erweiterung `pg_cron`): `select cron.schedule('expire-stale-checkins', '*/15 * * * *', 'select public.expire_stale_checkins()');`

## Stripe

Checkout (inklusive Tarifwahl für Mitglieder) und signierte, idempotente Webhook-Verarbeitung sind angelegt, aber noch nicht end-to-end mit Testkonten abgenommen. Den Webhook-Endpunkt `/api/stripe/webhook` in Stripe für `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.payment_failed`, `invoice.created`, `invoice.voided` und `invoice.deleted` einrichten. Migration `0014_plan_stripe_link_and_qr_rotation.sql` wird für Stripe-Verknüpfung und QR-Rotation benötigt, `0015_reward_gaps.sql` für Checkout per QR-Code und den Ablauf offener Trainings, `0016_stripe_webhook_sync.sql` für die robuste Abo-Synchronisation: Ereignisse in falscher Reihenfolge überschreiben keinen neueren Stand, Tarifwechsel folgen dem Stripe-Preis, beide Payload-Formate (vor und ab API-Version 2025-03-31) werden gelesen, und ein zweites Abo oder ein unbekanntes Konto landet als Eintrag `stripe.duplicate_subscription` bzw. `stripe.subscription_unmatched` im Systemprotokoll, statt den Webhook dauerhaft scheitern zu lassen. Ein doppelt abgeschlossenes Abo muss in Stripe manuell gekündigt und erstattet werden. Benötigt werden Testschlüssel, Webhook-Secret und zugeordnete wiederkehrende Stripe-Preise in den Tarifen. Connect-Auszahlungen und weitere Billing-Abläufe sind noch offen. Keine echten Zahlungen zum Testen verwenden.

### Abo verwalten (Stripe-Kundenportal)

Mitglieder öffnen im Profil über «Abo verwalten» das Stripe-Kundenportal (`POST /api/billing/portal`): kündigen, Kündigung zurücknehmen, Zahlungsmittel ändern und Rechnungen ansehen. Bei offener Zahlung heisst der Knopf «Zahlungsmittel aktualisieren». Der Knopf «Abo kündigen» öffnet direkt die Kündigung (`{"action":"cancel"}`); danach leitet Stripe von selbst zu Gymora zurück, während das Portal nur einen Link «Zurück» hat. Einrichtung:

1. Migration `0027_member_billing_portal.sql` einspielen. Sie speichert das geplante Ende eines gekündigten Abos (`memberships.cancel_at`); die App zeigt dann «Gekündigt · endet am …». Test: `supabase/tests/member_billing_portal_rollback.sql` (meldet `member_billing_portal_rollback: ok`).
2. In Stripe unter Einstellungen → Billing → Kundenportal die Standardkonfiguration speichern, im Test- und im Livemodus: Kündigung **zum Ende der Abrechnungsperiode** erlauben, Zahlungsmittel aktualisieren und Rechnungsverlauf einschalten, Tarifwechsel ausschalten (Tarife wechseln Mitglieder nicht selbst). Ohne gespeicherte Konfiguration lehnt Stripe das Portal ab und die App meldet «Abo-Verwaltung gerade nicht erreichbar».
3. Unter Datenschutz und AGB im Portal die Links zur Website eintragen: `/agb` und `/privacy`.

### Guthaben einlösen (Abzug von der Abo-Rechnung)

Freigegebene Rewards werden automatisch von der nächsten Monatsrechnung abgezogen, höchstens bis zum Rechnungsbetrag; der Rest bleibt für den Folgemonat im Wallet. Es fliesst kein Geld zurück, darum gibt es keine Auszahlungs- oder Rückerstattungsgebühren, und Stripe berechnet seine Gebühr nur auf den verbleibenden Betrag. Die Gebühr auf diesen Betrag trägt Trifti; sie gehört in den Abo-Preis eingerechnet.

**MWST:** Der Tarifpreis ist der Endpreis inklusive 8,1 % MWST. Neue Abos bekommen dafür einen inklusiven Stripe-Steuersatz (legt die App beim ersten Abschluss selbst an); die Rechnung weist die enthaltene MWST aus, der Betrag fürs Mitglied bleibt gleich. Der Guthaben-Abzug trägt denselben Satz und mindert Umsatz und MWST: bei CHF 100 Abo und CHF 40 Guthaben bezahlt das Mitglied CHF 60, darin sind CHF 4.50 MWST. Vor dieser Änderung abgeschlossene Abos haben keinen Steuersatz. `STRIPE_CAMERA_TAX_MODE=none` schaltet die MWST auch hier aus.

Einrichtung, in dieser Reihenfolge:

1. Migration `0029_reward_redemption.sql` einspielen. Test: `supabase/tests/reward_redemption_rollback.sql` (meldet `reward_redemption_rollback: ok`).
2. Im Stripe-Webhook zusätzlich `invoice.created`, `invoice.voided` und `invoice.deleted` auswählen, im Test- und im Livemodus. Ohne `invoice.created` wird nichts abgezogen, obwohl das Portal den Abzug ankündigt.

Ablauf: Stripe erstellt bei der Verlängerung zuerst einen Rechnungsentwurf (`invoice.created`). Der Webhook reserviert das Guthaben (`reserve_invoice_credit`), setzt es als negative Position «Gymora-Guthaben aus deinen Trainings» auf den Entwurf und bestätigt es. Schlägt etwas vorübergehend fehl, antwortet der Webhook mit 500 und Stripe liefert erneut; doppelt gebucht wird nichts. Wird eine Rechnung storniert oder der Entwurf gelöscht, kommt das Guthaben zurück ins Wallet. Eine bereits bezahlte Rechnung, die im Stripe-Dashboard erstattet wird, bucht das Guthaben nicht automatisch zurück. Nach einer Kündigung gibt es keine weitere Rechnung und damit keinen Abzug; das Guthaben bleibt stehen und würde bei einem neuen Abo ab der zweiten Rechnung abgezogen. Die erste Rechnung eines Abos wird nie reduziert.

### E-Mails an Mitglieder

Gymora schickt vier kurze E-Mails: Willkommen (Abo aktiv), Zahlung fehlgeschlagen, Kündigung bestätigt und Abo beendet (wenn es ohne vorherige Kündigung endet, etwa nach offener Zahlung). Einrichtung:

1. Migration `0030_member_mails.sql` einspielen. Test: `supabase/tests/member_mails_rollback.sql` (meldet `member_mails_rollback: ok`).
2. Bei [Brevo](https://www.brevo.com) die eigene Domain authentifizieren, die Absenderadresse anlegen und einen **API-Schlüssel** erstellen (nicht den SMTP-Schlüssel). In Vercel `BREVO_API_KEY` und `MEMBER_MAIL_FROM` setzen (z. B. `Gymora <abo@<domain>>`). In Brevo unter Sicherheit → Autorisierte IPs das Blockieren unbekannter IP-Adressen für API-Schlüssel ausschalten: Vercel sendet von wechselnden Adressen, sonst bleiben Mails nach einiger Zeit hängen. In den Einstellungen für Transaktionsmails das anonyme Tracking einschalten. Ohne diese Werte wird nichts verschickt; nach zwei Tagen verfallen offene Mails, damit beim späteren Einschalten keine alten Meldungen rausgehen.
3. In Stripe die eigenen Kundenmails für fehlgeschlagene Zahlungen ausschalten, sonst kommen zwei. Rechnungen und Quittungen verschickt weiterhin Stripe, falls eingeschaltet.

Ein Datenbank-Trigger auf `memberships` merkt vor, was passiert ist; der Stripe-Webhook verschickt es direkt danach. Klappt das nicht, holt der Zeitgeber (alle 5 Minuten `/api/cron/member-mails`, siehe «Zeitgeber») es nach, höchstens fünf Versuche. Texte: `lib/member-mails.ts`.

### E-Mails zu Studio-Bewerbungen

Bewirbt sich ein Studio, gehen zwei E-Mails raus: ein Hinweis an `OPERATOR.email` (`lib/legal.ts`, derzeit info@gymora.ch) und eine Eingangsbestätigung an das Studio. Bei der Freigabe folgt eine dritte an das Studio mit den nächsten Schritten. Eine Ablehnung verschickt nichts. Einrichtung: Migration `0040_partner_mails.sql` (Test: `supabase/tests/partner_mails_rollback.sql`); Schlüssel und Absender sind dieselben wie bei den Mitglieder-Mails. Klappt der Versand nicht sofort, holt der Zeitgeber ihn nach. Texte: `lib/partner-mails.ts`.

### Warteliste, Rechner und Verkaufspause

`/warteliste` sammelt Interessierte für den Start in Zürich (Migration `0042_waitlist.sql`), `/rechner` zeigt, was ein Training mit dem heutigen Abo kostet. Ein Eintrag zählt erst nach dem Bestätigen über den Link in der E-Mail (`lib/waitlist-mails.ts`, gleiche Einstellungen wie die Mails an Mitglieder). Unbestätigte Einträge löscht der Zeitgeber nach 14 Tagen, Abmelden löscht sofort. Pro Tag gehen höchstens 150 Mails der Warteliste raus, damit genug für Mitglieder und Studios bleibt.

Die Herkunft steht im Link, zum Beispiel `/warteliste?von=reddit` oder `/rechner?von=reddit`; wer über den Rechner kommt, erhält die Endung `-rechner`. Wer sich zuerst auf der Startseite oder im Beispiel-Rundgang umschaut, behält die Herkunft im Link (`components/origin-link.tsx`), auf dem Gerät wird nichts gespeichert. Benutzte Rechner und Aufrufe der Warteliste werden nur anonym pro Tag und Link gezählt; im Spiel, wo das Formular direkt unter dem Ergebnis steht, zählt das erste Antippen (Aufrufe ab Migration `0045_waitlist_channels.sql`).

`/spiel` ist das Rätsel des Tages («Der grüne Faden»). Die Seite wird als fertige Datei ausgeliefert; Rätsel, Uhr und Spielstand laufen nur im Browser (`components/game/faden-game.tsx`, `lib/domain/faden.ts`). Die Spielregeln sind in Blood 0.0.28 geschrieben (`tools/faden/faden.blood`) und liegen fertig gebaut in `public/spiel/faden.wasm`; Vercel und CI brauchen Blood nicht. Nach einer Änderung in `tools/faden` neu bauen mit `BLOOD_CPU=-mno-simd128 blood build faden.root -o ../../public/spiel/faden.wasm --emit cdylib --target wasm32-unknown-unknown` und `v` in `faden-game.tsx` erhöhen. Der Spielstand ist gespeichert im `localStorage` unter `gymora-faden`. Jeder Kalendertag hat eine Nummer, daraus entsteht auf jedem Gerät dasselbe Rätsel mit genau einer Lösung. Nr. 1 ist der 31. Dezember 2026. Wer die Regeln der Erzeugung ändert, ändert auch alle künftigen Rätsel. Wer nach dem Spiel auf die Warteliste geht, erhält die Herkunft `spiel` oder zum Beispiel `instagram-spiel`. Eine Datenbankänderung ist nicht nötig.

**Admin → Warteliste** zeigt Einträge, Wunschstudios und was jeder Kanal bringt, erstellt Links und QR-Codes pro Kanal, löscht einzelne Einträge und schaltet den **Abo-Verkauf**. Nach der Migration ist er pausiert: Niemand kann ein neues Abo buchen, und die Startseite führt zur Warteliste. Laufende Abos sind nicht betroffen. Zum Start «Verkauf öffnen» drücken.

**Nachricht an die Warteliste** (Migration `0043_waitlist_news.sql`): schreiben, Testmail an sich selbst, freigeben. Die Datenbank verschickt nur den getesteten Text, nur an bestätigte Adressen und höchstens einmal in 30 Tagen. Absender, Grund und persönlicher Abmeldelink kommen automatisch dazu. Pro Tag gehen höchstens 100 solcher Mails raus, der Zeitgeber verschickt den Rest an den folgenden Tagen; bis dahin lässt sich der Versand stoppen.

## Studios verwalten

Migration `0028_gym_management.sql` (Test: `supabase/tests/gym_management_rollback.sql`, meldet `gym_management_rollback: ok`):

- **Studio-Profil** (`/gym/profile`): Inhaber und Admins pflegen Beschreibung, Adresse, Telefon, Website und die Öffnungszeiten des Hauptstandorts (`PATCH /api/gym/profile`, RPC `update_gym_profile`). Studio-Teams (gym_manager) sehen das Profil nur. Status, Team und Auszahlungskonto bleiben beim Admin. Öffnungszeiten werden als `{"mon":"06:00-22:00","sat":"08:00-12:00, 14:00-18:00"}` gespeichert; ein fehlender Tag heisst geschlossen.
- **Status** (Admin → Partner-Gyms → Zeile öffnen): freigeben, in Prüfung nehmen, ablehnen, sperren und wieder freigeben (`POST /api/admin/gyms`, RPC `admin_set_gym_status`). Sperren und Ablehnen verlangen einen Grund, der im Systemprotokoll steht. Gesperrte Studios verschwinden für Mitglieder, Check-ins sind dort nicht möglich. Freigeben geht nur mit aktivem Standort.
- **Inhaber zuweisen**: per E-Mail eines registrierten Kontos (RPC `admin_assign_gym_owner`); das Konto wird Studio-Inhaber. Damit bekommen auch vom Admin angelegte Studios einen Betreiber.

## Passwort zurücksetzen

`/login` und `/registrieren` haben je eine eigene Seite (`components/auth/`); `?next=` bleibt beim Wechsel erhalten. Auf der Login-Seite führt «Passwort vergessen?» zur Eingabe der E-Mail-Adresse (`/login?mode=reset`). Supabase schickt einen Link; danach legt die Person unter `/auth/passwort` ein neues Passwort fest (mindestens 12 Zeichen) und landet in ihrem Bereich. Die Antwort ist gleich, ob es ein Konto gibt oder nicht.

- Standardmässig enthält der Link einen Code für `/auth/callback`. Der funktioniert nur im selben Browser, in dem der Link angefordert wurde. Wer das Zurücksetzen in der App anfordert und den Link im Mailprogramm öffnet, landet sonst wieder auf «Link abgelaufen».
- Darum in Supabase unter Authentication → Emails → «Reset Password» die Vorlage auf den Token-Link umstellen, der in jedem Browser funktioniert:
  `<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Neues Passwort festlegen</a>`
  Betreff und Text dabei auf Deutsch setzen. `Site URL` (Authentication → URL Configuration) muss die Adresse der produktiven Website sein.
- Für eigene Absenderadresse und zuverlässige Zustellung unter Authentication → Emails → SMTP einen eigenen Mailversand (z. B. Brevo, dort mit dem SMTP-Schlüssel) eintragen; der eingebaute Supabase-Versand ist nur für Tests gedacht und stark begrenzt.

## Geräte-Auslastung

Seiten `/gym/usage` und `/admin/usage`. Migration `0017_device_usage.sql` zeichnet aus den Meldungen des Live-Floor-Kamera-Workers Zeiträume pro Gerät auf (frei, belegt, wird frei; keine Bilder, keine Personen). Auslastung ist der Anteil der Zeit, in der die Kamera das Gerät belegt sah; Kameraausfälle über 2 Minuten zählen nicht. Daten entstehen erst ab dem Einspielen der Migration. Mitglieder sehen im Live Floor einen Hinweis, ob ein Gerät um diese Zeit meist frei ist (Durchschnitt der letzten 4 Wochen). Datenbanktest: `supabase/tests/device_usage_rollback.sql`. Mit Migration `0018` nennt die Auswertung zudem die Spitzenstunde jedes Geräts und zeigt Hinweise: Engpass (Gerät zur Spitzenzeit mindestens 85 % belegt, mit freiem Ausweichgerät oder dem Vorschlag, ein zusätzliches Gerät zu prüfen) und selten genutzte Geräte.

## Studio-Seiten für Mitglieder

Mitglieder öffnen aus «Gyms» die Seite eines Studios (`/member/gyms/<id>`): Fotos, Öffnungszeiten mit «Jetzt geöffnet», Ausstattung, Anzahl Geräte mit Live-Anzeige, Telefon, Website und Route. «Route planen» öffnet Google Maps erst nach dem Antippen; eine eingebettete Karte gibt es nicht. Inhaber und Admins pflegen Fotos (höchstens acht, im Browser verkleinert) und Ausstattung unter **Gym-Profil**. Einrichtung: Migration `0033_gym_pages.sql` einspielen; sie legt auch den privaten Speicherbereich `gym-photos` an. Test: `supabase/tests/gym_pages_rollback.sql` (meldet `gym_pages_rollback: ok`). Ohne die Migration zeigt die Seite Adresse, Kontakt und Öffnungszeiten.

## 360°-Rundgang

Inhaber (`/gym/rundgang`) und Admins (`/admin/rundgang`) laden pro Bereich ein vollständiges 360°-Foto hoch (JPG, doppelt so breit wie hoch, höchstens 15), benennen die Bereiche, setzen den Startblick und die Wege dazwischen und veröffentlichen. Der Browser verkleinert auf 4096 und 1024 Pixel Breite und entfernt dabei Ort und Zeit. Öffentlich ist `/rundgang/<slug>` erst, wenn der Rundgang veröffentlicht **und** das Studio freigegeben ist; vorher sehen ihn nur die Bearbeitenden. Mitglieder öffnen ihn von der Studio-Seite aus.

Einrichtung: Migration `0044_gym_tours.sql` einspielen; sie legt den privaten Speicherbereich `gym-tours` an. Test: `supabase/tests/gym_tours_rollback.sql`. Die Ansicht ist eigener WebGL-Code (`lib/tour/panorama.ts`) ohne Zusatzbibliothek und ohne fremde Dienste.

`/rundgang/beispiel` zeigt ein erfundenes, am Computer erzeugtes Studio für Vorführungen, auch ohne Migration. Die Bilder liegen in `public/rundgang`, das Blender-Skript in `tools/tour-demo/gym.py`. Die Standbilder für Startseite, Partnerseite, Warteliste und Studio-Anmeldung liegen in `public/szenen` und entstehen mit `tools/tour-demo/stills.py`; das Kamerabild und die Figuren der Live-Floor-Seite `/coach` in `public/szenen/kamera` mit `tools/tour-demo/kamera.py` und `ausschneiden.py`.

Die vier Übersichten (`/member`, `/gym`, `/admin`, `/installateur`) zeigen je ein Objekt, das aus den Daten zusammengesetzt wird: Langhantel, Studio-Modell, Häuserzeile, Kameras. Orange ist für die eine Sache reserviert, die gerade jemanden braucht; welche das ist, entscheidet `lib/portal/cockpit.ts`. Die Einzelteile liegen in `public/helden` und entstehen mit `tools/tour-demo/helden.py` und `helden-zuschnitt.py`.

Die drei Rollenfilme (Mitglied, Studio, Live Floor) entstehen vollständig aus Code in `tools/filme`: `welt.py` ist die gemeinsame Stadt, `mitglied.py`, `studio.py` und `livefloor.py` sind die Szenen, `texte.json` die Einblendungen, `ton.py` Musik und Geräusche. Bilder rendern mit `python mitglied.py 810 8 <ordner> 0-527` (Blender als Python-Modul `bpy`), zusammensetzen mit `sh schnitt.sh mitglied <ordner> film.mp4`. Die Fassungen für Startseite, `/partners` und `/coach` liegen in `public/filme` und entstehen mit `WEB=1 sh schnitt.sh …`; ihr Schluss nennt weder Adresse noch den heutigen Stand. Die Fassungen für Social Media liegen nicht im Repository. Die beiden Instagram-Storys zum Rätsel (`spiel` und `samstag`) zeichnet `node story.cjs samstag <ordner>` im Browser, den Ton dazu macht `python ton.py samstag ton.wav <ordner>/takt.json`.

Die Unterseiten folgen derselben Regel (`app/portal-ui.css`): Grau und Schwarz, Orange nur bei Status `warn` und `alert` und nur, wenn die Zahl nicht 0 ist (`lib/portal/status.ts`, `KpiGrid`). Einzige Ausnahmen sind die Geräte-Ampel, die Zonenfarben und die Strava-Farbe.

## Kamera-Schlüssel pro Studio

Jedes Studio bekommt einen eigenen Schlüssel für seinen Kamera-Rechner. Er gilt nur für Kameras dieses Studios, gespeichert wird nur sein Hash. Einrichtung ohne Unterbruch:

1. Migration `0031_camera_worker_keys.sql` einspielen. Test: `supabase/tests/camera_worker_keys_rollback.sql` (meldet `camera_worker_keys_rollback: ok`).
2. Unter **Zonen & Kameras** (`/gym/zones`, Admins `/admin/zones`) beim Studio «Schlüssel erstellen», kopieren und auf dem Kamera-Rechner als `LIVE_FLOOR_INGEST_TOKEN` eintragen; Worker neu starten. Alle Kameras eines Studios müssen gewechselt sein: Ab dem ersten Einsatz des eigenen Schlüssels lehnt Gymora den gemeinsamen Schlüssel für dieses Studio ab.
3. Wenn alle Studios einen eigenen Schlüssel benutzen, `LIVE_FLOOR_INGEST_TOKEN` in Vercel löschen.

Bei Verlust: neuen Schlüssel erstellen, auf dem Rechner eintragen, alten sperren.

## Zonen, Ampel und Eingangs-Display

Migration `0018_live_floor_zones.sql` in Supabase einspielen (ergänzt `gym_devices.max_minutes` und die Auswertung; mehrfach ausführbar). Datenbanktest: `supabase/tests/live_floor_zones_rollback.sql`.

- `/gym/zones` und `/admin/zones` (Zonen & Kameras): Kameras anlegen, umbenennen, löschen. Auf einem Standbild der Kamera jedes Gerät als Rechteck oder Vieleck umranden, Eckpunkte ziehen, Zonen verschieben, Name, Kategorie und Höchstdauer setzen, speichern, löschen. Das Standbild bleibt im Browser (wird nicht hochgeladen); es entsteht z. B. mit `python worker.py --snapshot kamera.jpg`. Danach die Worker-Konfiguration der Kamera laden und den Worker neu starten. Ändern dürfen Studio-Inhaber (`gym_owner`) und Admins; Manager sehen die Zonen nur.
- Ampel im Live Floor und auf dem Display: grün frei, rot belegt (mit Dauer), gelb „Wird gerade frei“ oder „Sollte bald frei werden“, wenn ein Gerät länger als seine Höchstdauer belegt ist (Vorschlag: Cardio 30, Kraft 15 Minuten), grau ohne Kameradaten.
- `/gym/display` (Eingangs-Display): Vollbildanzeige „Geräte jetzt“ für einen Bildschirm am Eingang, aktualisiert alle 5 Sekunden, nur Gerätestatus, keine Bilder von Personen.
- Hinweisschild: Vorlage zum Ausdrucken im Zonen-Editor. Keine Rechtsberatung, vor dem Aushang prüfen lassen (nDSG, bei EU-Bezug DSGVO).

## Wiederholungen zählen (Pose-Erkennung, freiwillig)

Migration `0019_pose_sessions.sql` in Supabase einspielen. Datenbanktest: `supabase/tests/pose_sessions_rollback.sql`.

- Mitglieder aktivieren die Funktion im Live Floor mit einer ausdrücklichen Einwilligung (Version `2026-12`, Text in `components/pose-coach.tsx`). Danach wählen sie Gerät und Übung und starten einen Satz. Die App zeigt die Wiederholungen live und Hinweise: Bewegung unvollständig, zu schnell, ungleichmässig.
- Ausgewertet wird nur während eines gestarteten Satzes und nur in der Zone dieses Geräts. Ein Satz endet von selbst nach 10 Minuten ohne gezählte Bewegung oder nach 45 Minuten. Pro Mitglied und pro Gerät läuft höchstens ein Satz.
- Gespeichert werden nur Übung, Gerät, Anzahl Wiederholungen und Hinweise. Keine Bilder, keine Körperpunkte. Nur das Mitglied sieht seine Sätze (und Gymora-Admins für Support), das Studio nicht. Widerruf in der App löscht den Verlauf.
- Der Kamera-Worker lädt das Pose-Modell (MediaPipe Pose, Apache-2.0) erst, wenn an seiner Kamera ein Satz läuft (abschalten mit `--no-pose`). Er erfährt nur Satz-ID, Gerät und Übung, nicht wer trainiert.
- Grenzen: Steht eine andere Person in der Zone, kann sie mitgezählt werden. Die Schwellen sind Startwerte und müssen pro Kamerawinkel vor Ort geprüft werden. Einwilligungstext und Hinweisschild vor dem Start rechtlich prüfen lassen (Gesundheits-/Körperdaten, nDSG/DSGVO).

## Kamera-Paket (Angebot an Studios)

Migration `0020_camera_packages.sql` in Supabase einspielen. Datenbanktest: `supabase/tests/camera_orders_rollback.sql`.

- Studios sehen unter **Kamera-Paket** (`/gym/kameras`) die Pakete Starter, Standard und Pro mit Preisen, die geprüften Kameras, den Ablauf und die Datenschutzpunkte. Inhaber und Manager senden eine unverbindliche Anfrage (Geräte, Fläche, Deckenhöhe, Netzwerk, Display, Wiederholungszähler, Wunschzeitraum, Kontakt). Pro Studio ist immer nur eine Anfrage offen.
- Der Stand erscheint oben auf der Seite: Anfrage, Angebot, angenommen, Begehung, Montage, installiert, live, mit dem nächsten Schritt und dem Verlauf. Ein Angebot annehmen oder ablehnen kann nur der Studio-Inhaber, eine unbeantwortete Anfrage kann zurückgezogen werden.
- Gymora-Admins bearbeiten alles unter **Kamera-Aufträge** (`/admin/kamera-auftraege`): Status, Angebotspreise, Hinweis zum Angebot, Installationspartner, Termine für Begehung und Montage, Notizen (intern oder für das Studio sichtbar). Neue Anfragen erscheinen zusätzlich als Hinweis bei **Akquise & Leads**.
- Paketpreise und Sichtbarkeit sowie die Liste geprüfter Kameras (im Test, freigegeben, ausgemustert) pflegt der Admin dort ebenfalls. Studios sehen nur aktive Pakete und freigegebene Kameras.
- Die Preise aus der Migration (CHF, exkl. MWST) sind Platzhalter, bis die Pauschalen des Installationspartners feststehen. Ein erneutes Einspielen der Migration überschreibt geänderte Preise nicht.
- Jeder Statuswechsel landet im Verlauf und im Systemprotokoll.

### Phase 2: Fotos, Installateur, Abnahme, Abo, Störungsmeldung

Migration `0021_camera_phase2.sql` nach `0020` in Supabase einspielen (legt auch den privaten Storage-Bucket `camera-order-photos` an). Datenbanktest: `supabase/tests/camera_phase2_rollback.sql`. Ohne 0021 läuft das Portal mit dem Stand von Phase 1 weiter; die neuen Aktionen antworten dann mit einem Hinweis.

- Fotos der Fläche: Inhaber und Manager laden bei der Anfrage und solange Anfrage oder Angebot offen sind bis zu 10 Fotos hoch (JPEG, PNG, WebP, max. 5 MB; der Browser verkleinert auf 1600 px). Upload über signierte URLs in den privaten Bucket. Admin und zugeteilter Installateur sehen die Fotos. Sobald der Auftrag live geht oder storniert wird, werden Fotos und Dateien gelöscht.
- Installateur-Zugang (`/installateur`): Der Admin legt unter **Kamera-Aufträge → Installateure** eine Firma an und verknüpft ein bestehendes Gymora-Konto per E-Mail. Im Auftrag teilt er den Installateur zu. Der Installateur sieht nur zugeteilte Aufträge (Adresse, Kontakt, Termine, Fakten, Fotos, für ihn sichtbare Notizen, keine Preise), meldet „Begehung erledigt“ und „Montage fertig“ (setzt den Status auf installiert) und füllt das Abnahmeprotokoll aus. Wird die Zuteilung entfernt, verliert er den Zugriff.
- Abnahme: Protokoll pro Kamera (Bild ok, Zonen eingezeichnet, Gerät erkannt, Datenschutz-Hinweis angebracht, Display falls bestellt). Der Studio-Inhaber unterschreibt mit seinem Namen; erst wenn alle Punkte erfüllt sind, geht der Auftrag live.
- Monatsgebühr über Stripe: Nach angenommenem Angebot schliesst der Inhaber das Abo über Stripe Checkout ab (Betrag aus dem Angebot, CHF, monatlich). Mit Migration `0032_camera_setup_fee.sql` kommt die Einrichtungsgebühr aus dem Angebot einmalig auf die erste Rechnung; bezahlt gilt sie nach `checkout.session.completed` oder bei verzögerter Zahlung nach `invoice.paid`, und ein späteres neues Abo verrechnet sie nicht nochmals. Hat ein Studio die Einrichtung schon anders bezahlt, im Auftrag (`/admin/kameras`) vor dem Abschluss «Separat bezahlt» drücken. Test: `supabase/tests/camera_setup_fee_rollback.sql` (meldet `camera_setup_fee_rollback: ok`). Der Angebotspreis ist netto; Checkout schlägt die MWST auf und verlangt die Rechnungsadresse. `STRIPE_CAMERA_TAX_MODE`: `rate` (Standard, 8,1 % als Stripe-Steuersatz, der beim ersten Checkout angelegt oder mit `STRIPE_CAMERA_TAX_RATE_ID` vorgegeben wird), `automatic` (Stripe Tax, Schweizer Registrierung in Stripe Tax nötig) oder `none` (keine MWST, etwa solange keine MWST-Pflicht besteht). Das Studio sieht den Betrag netto und inkl. MWST. Die MWST-Nummer des Unternehmens und die Firmenadresse in den Rechnungseinstellungen von Stripe hinterlegen, damit die Rechnungen sie zeigen. Ereignisse mit `metadata.kind = camera_package` leitet `/api/stripe/webhook` an `apply_camera_billing_event` weiter, alle anderen wie bisher an die Mitgliedschaften. Zusätzlich zu den oben genannten Ereignissen `checkout.session.completed`, `checkout.session.expired` und `invoice.paid` im Stripe-Webhook aktivieren.
- Störungsmeldung: `/api/cron/camera-health` (GET oder POST mit `Authorization: Bearer <CRON_SECRET>`) öffnet eine Störung, wenn eine aktive Kamera seit 30 Minuten nichts gemeldet hat, schliesst sie wieder, sobald sie meldet oder deaktiviert wird, und schickt einmal pro Störung eine E-Mail an die Studio-Inhaber (über Brevo, nur wenn `BREVO_API_KEY` und `CAMERA_ALERT_FROM` gesetzt sind). Kameras, die noch nie gemeldet haben, lösen keine Störung aus. Studios sehen offene Störungen auf `/gym/kameras`, Admins unter **Störungen**.
- Zeitgeber: Mit Migration `0036_app_timer.sql` ruft die Datenbank `/api/cron/camera-health` und `/api/cron/member-mails` alle 5 Minuten selbst auf (`pg_cron` und `pg_net`). Einmal pro Projekt im SQL Editor starten: `select public.start_app_timer('https://<produktions-domain>');` (ohne Umleitung, sonst kommt der Aufruf nicht an). Kontrolle nach einigen Minuten: `select public.app_timer_status();` – `received_last_hour` muss mit `sent_last_hour` mitwachsen. Anhalten: `select public.stop_app_timer();`. Ein Schlüssel ist nicht nötig: Jeder Aufruf trägt einen Einmalcode, den die App in der Datenbank einlöst. Test: `supabase/tests/app_timer_rollback.sql`.
- Reserve: Der GitHub-Workflow `.github/workflows/camera-health.yml` ruft dieselben Endpunkte auf, geplant alle 15 Minuten; GitHub startet ihn aber oft erst nach Stunden. Dafür im Repository die Secrets `GYMORA_URL` (z. B. `https://<produktions-domain>`) und `CRON_SECRET` (derselbe Wert wie in Vercel) setzen; fehlen sie, endet der Lauf ohne Fehler mit einem Hinweis. Eine Vercel Deployment Protection darf den Aufruf nicht blockieren.
- Umgebungsvariablen (Vercel, serverseitig, nicht mit `NEXT_PUBLIC_`): `CRON_SECRET` (mindestens 16 Zeichen), optional `BREVO_API_KEY` und `CAMERA_ALERT_FROM` (verifizierte Absenderadresse), optional `STRIPE_CAMERA_TAX_MODE` und `STRIPE_CAMERA_TAX_RATE_ID`; für das Abo die bestehenden `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` und `NEXT_PUBLIC_APP_URL`.

## Trainings-Export an Apple Health und Health Connect (Phase 1)

Migration `0022_health_export.sql` nach `0021` in Supabase einspielen (mehrfach ausführbar). Datenbanktest: `supabase/tests/health_export_rollback.sql`.

- Mitglieder erlauben den Export im Profil (`/member/profile`) mit einer ausdrücklichen Einwilligung (Version `2026-12-18` seit Phase 4, Text in `components/health-export-card.tsx`) und beenden ihn dort jederzeit. Standard ist aus.
- Datenquelle für die kommende Gymora-App: `GET /api/health-export/trainings?since=<ISO-Zeit>&limit=<1–200>` mit der Sitzung des Mitglieds. Antwort: `format`, `trainings` (je `id`, `external_id`, `activity`, `title`, `start`, `end`, `duration_minutes`, `gym`) und `next_since` für die nächste Seite. Nur eigene Check-ins mit Status `checked_out`, älteste zuerst; ohne Einwilligung `403 consent_required`.
- `since` zählt inklusive, damit gleichzeitig endende Trainings nicht zwischen zwei Seiten verloren gehen. Die App überspringt bereits geschriebene `external_id`s (HealthKit: Workout-Metadaten, Health Connect: `clientRecordId`).
- Keine Kalorien, kein Puls, keine Distanz: Gymora misst sie nicht. Gymora liest aus Apple Health und Health Connect nichts aus.
- Das eigentliche Schreiben in Apple Health und Health Connect folgt in Phase 2 (iOS) und Phase 3 (Android) mit einer nativen App-Hülle. Bis dahin hat die Einwilligung keine sichtbare Wirkung für das Mitglied; die Karte sagt das.

### Phase 2: iPhone-App mit Apple Health

Capacitor-Hülle (`ios/`, `capacitor.config.ts`) um die gehostete Mitglieder-App, dazu das lokale Plugin `mobile/plugins/gymora-health` (Swift, HealthKit). Die App lädt die Web-App von `GYMORA_APP_URL`; Login, API und Updates bleiben im Web.

- Das Plugin fragt nur nach Schreibrecht für Workouts und liest nichts. Jedes Training wird ein Workout (Krafttraining, drinnen) mit Studio und Ort in den Metadaten und der `external_id` als Sync-Kennung. Auf dem Gerät gespeicherte IDs verhindern doppelte Einträge.
- Die Web-App überträgt neue Trainings beim Öffnen der App, beim Zurückkehren in den Vordergrund (höchstens alle 15 Minuten), nach dem Check-out und per Knopf im Profil. Nur bei offener App, weil Apple Health bei gesperrtem Gerät Workouts verlieren kann. Die Position steht pro Konto im Gerät; bei einem Fehler bleibt sie vor dem fehlgeschlagenen Training stehen.
- Erstellen auf einem Mac mit Xcode und Node.js 24 (die Capacitor-CLI 9 verlangt Node 24):

```bash
GYMORA_APP_URL=https://<adresse-der-web-app> npm run mobile:sync
```

```bash
npm run mobile:open
```

- In Xcode: Team wählen, Bundle-ID prüfen (Vorschlag `ch.trifti.gymora`, im Apple-Developer-Konto registrieren), HealthKit-Capability ist über `ios/App/App/App.entitlements` gesetzt. Auf einem echten iPhone testen (der Simulator hat Apple Health, zeigt aber keine echten Fehler bei gesperrtem Gerät).
- Für die App-Store-Prüfung: öffentliche Datenschutzerklärung mit dem Abschnitt zum Export (`/privacy`), und die App-Datenschutzangaben in App Store Connect für alle Daten der Mitglieder-App ausfüllen.
- Ungeprüft, weil in der Entwicklungsumgebung kein Xcode verfügbar war: Kompilieren des Swift-Codes, die HealthKit-Abfrage und das Schreiben auf einem Gerät.

### Phase 3: Android-App mit Health Connect

Capacitor-Hülle für Android (`android/`) mit demselben Plugin `gymora-health`, Kotlin-Teil in `mobile/plugins/gymora-health/android`. `npm run mobile:sync` richtet iOS und Android zusammen ein.

- Das Plugin fragt nur nach `WRITE_EXERCISE` und liest nichts. Jedes Training wird eine Trainingseinheit (`ExerciseSessionRecord`, Krafttraining) mit Titel, Studio und Ort als Notiz und der `external_id` als `clientRecordId`; dasselbe Training noch einmal ersetzt den Eintrag statt ihn zu verdoppeln. Auf dem Gerät gespeicherte IDs verhindern unnötige Schreibvorgänge.
- Health Connect verlangt eine Seite mit dem Grund für die Berechtigung. Die App öffnet dafür `/privacy` der Web-App (Android 13 und älter über `ACTION_SHOW_PERMISSIONS_RATIONALE`, ab Android 14 aus den Systemeinstellungen).
- Unter Android 13 und älter brauchen Mitglieder die App Health Connect aus dem Play Store; ab Android 14 ist sie Teil des Systems. Die Profil-Karte sagt das.
- Erstellen mit Android Studio oder auf der Kommandozeile (JDK 21, Android-SDK mit Plattform 37):

```bash
GYMORA_APP_URL=https://<adresse-der-web-app> npm run mobile:sync
```

```bash
cd android && ./gradlew :gymora-health:testDebugUnitTest :app:assembleDebug
```

- Für Google Play: im Play Console das Formular zur Health-Connect-Nutzung ausfüllen (nur Schreiben von Trainings, Begründung wie im Datenschutzhinweis), öffentliche Datenschutzerklärung angeben, App mit eigenem Schlüssel signieren (siehe «Android-App in Google Play»). Die Paket-ID ist `ch.trifti.gymora` (Vorschlag, wie bei iOS).

#### Android-App in Google Play

App-Icon, Startbildschirm und Store-Grafiken kommen aus `public/branding/gymora-icon.svg` und `gymora-logo.svg`: adaptives Icon mit einfarbiger Ebene (Android 13 und neuer), Store-Icon `mobile/store/play-icon-512.png`, Feature-Grafik `mobile/store/play-feature-1024x500.png`. Das iPhone-Icon und der iPhone-Startbildschirm wurden aus derselben Vorlage erzeugt.

1. **Upload-Schlüssel einmal erzeugen** und sicher aufbewahren (Passwort-Manager, nicht im Repository). Google Play signiert die App für die Geräte selbst (Play App Signing); der Upload-Schlüssel beweist nur, dass ein Bundle von Trifti kommt. Geht er verloren, setzt ihn nur der Play-Support zurück.

```bash
keytool -genkeypair -v -keystore gymora-upload.jks -alias gymora-upload -keyalg RSA -keysize 2048 -validity 10000
```

2. **Bundle bauen**, auf einem von zwei Wegen:
   - **GitHub Actions (ohne Android Studio):** unter Settings → Secrets and variables → Actions die Secrets `GYMORA_URL`, `ANDROID_UPLOAD_KEYSTORE_BASE64` (die `.jks`-Datei base64-kodiert: Linux `base64 -w0 gymora-upload.jks`, macOS `base64 -i gymora-upload.jks`), `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS` und `ANDROID_UPLOAD_KEY_PASSWORD` anlegen. Dann Actions → «Android release» → «Run workflow» mit der Versionsnummer. Das signierte `app-release.aab` liegt danach als Artefakt «gymora-android» beim Lauf. Die `versionCode` ist die Laufnummer des Workflows und steigt dadurch bei jedem Build.
   - **Lokal:** `android/keystore.properties.example` nach `android/keystore.properties` kopieren und ausfüllen (die Datei ist von Git ausgenommen), dann:

```bash
GYMORA_APP_URL=https://<adresse-der-web-app> npm run mobile:sync
```

```bash
cd android && ./gradlew -PgymoraVersionCode=2 -PgymoraVersionName=1.0.1 :app:bundleRelease
```

   Ein Release-Build bricht ab, wenn `GYMORA_APP_URL` beim Sync fehlte, damit nie die Platzhalter-Seite in den Store kommt. Ohne Schlüssel entsteht ein unsigniertes Bundle, das Google Play ablehnt.

3. **In der Play Console** (Konto auf die Trifti GmbH):
   - App «Gymora» anlegen, Standardsprache Deutsch. Play App Signing eingeschaltet lassen.
   - Das erste Bundle im Track «Interner Test» hochladen und auf eigenen Android-Geräten über Google Play installieren: Health-Connect-Berechtigung erteilen, ein Training ein- und auschecken, in Health Connect prüfen.
   - Store-Eintrag: Kurz- und Langbeschreibung, Icon und Feature-Grafik aus `mobile/store/`, mindestens zwei Screenshots vom Handy.
   - App-Inhalte: Datenschutzerklärung (öffentliche Adresse von `/privacy`), Datensicherheit (alle Daten der Mitglieder-App, nicht nur der Export), Gesundheits-Apps und Health-Connect-Berechtigung (nur `WRITE_EXERCISE`, Zweck: abgeschlossene Gym-Trainings mit Einwilligung des Mitglieds eintragen, kein Lesen), Zielgruppe, Inhaltseinstufung, Werbung (keine).
   - Danach geschlossener oder offener Test und Produktion. Welche Testphase Google für das Konto verlangt, zeigt die Play Console.

### Phase 4: Sätze aus dem Kamera-Coach

Migration `0023_health_export_sets.sql` nach `0022` einspielen (mehrfach ausführbar). Datenbanktest: `supabase/tests/health_export_sets_rollback.sql`.

- Jedes Training in `GET /api/health-export/trainings` hat jetzt `sets`: die Sätze aus dem Kamera-Coach während des Trainings, je `exercise`, `label`, `repetitions`, `start` und `end`, älteste zuerst. Ohne Kamera-Coach ist die Liste leer. `format` bleibt `1`; ältere App-Versionen übergehen das Feld.
- Ein Satz zählt, wenn er im selben Studio zwischen Check-in und Check-out lief und mindestens eine Wiederholung hat. Er wird auf die Zeit des Trainings gekürzt; ein abgelaufener Satz endet bei seiner letzten gezählten Bewegung. Formhinweise werden nicht übertragen.
- Ein Check-out beendet einen noch laufenden Satz (Trigger auf `checkins`), damit die Sätze eines Trainings beim Export feststehen.
- Health Connect: jeder Satz wird ein `ExerciseSegment` mit Wiederholungen (Kniebeuge, Beinpresse, Bankdrücken, Schulterdrücken, Armcurl, Latzug; Rudern als Gewichtheben, weil Health Connect kein Kabel- oder Maschinenrudern kennt).
- Apple Health hat kein Feld für Wiederholungen: jeder Satz wird eine Workout-Aktivität mit Übung und Wiederholungen in den Metadaten, das Workout bekommt eine Zusammenfassung (`GymoraSets`, `GymoraRepetitions`).
- Die Einwilligung hat deshalb die neue Version `2026-12-18`; frühere Einwilligungen gelten nicht mehr, bis das Mitglied neu zustimmt.
- Fehlt Migration `0023`, liefert der Endpunkt die Trainings ohne Sätze.

### Phase 5: Export an Strava (optional)

Migration `0024_strava_export.sql` nach `0023` einspielen (mehrfach ausführbar). Datenbanktest: `supabase/tests/strava_export_rollback.sql`. Ohne `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` und `STRAVA_TOKEN_KEY` bleibt der Export aus und die Profil-Karte unsichtbar.

- Mitglieder verbinden im Profil ihr eigenes Strava-Konto (OAuth, nur Scope `activity:write`) mit eigener Einwilligung (Version `2026-12-18`). Danach legt der Server für jedes ab dann abgeschlossene Training eine manuelle Aktivität an: `WeightTraining`, Titel «Training bei …», Beginn in Zürcher Ortszeit, Dauer, Studio und Ort sowie die Sätze aus dem Kamera-Coach in der Beschreibung. Auf Wunsch sichtbar nur für das Mitglied (`only_me`).
- Auslöser: direkt nach dem Check-out (`after()` in `/api/checkins/complete`), «Jetzt übertragen» im Profil und stündlich `/api/cron/strava-sync` (Workflow `strava-sync.yml`, gleiche Secrets wie `camera-health`). Jedes Training wird vor dem Senden in `strava_exports` beansprucht, damit es nie doppelt in Strava landet.
- Gespeichert werden nur Strava-Konto-ID, Scope, die mit `STRAVA_TOKEN_KEY` (AES-256-GCM) verschlüsselten Tokens, die Einwilligung und welche Trainings übertragen wurden; keine Strava-Aktivitäts-IDs, keine gelesenen Strava-Daten. Mitglieder und Studios können diese Tabellen nicht lesen; nur der Server mit dem Service-Role-Schlüssel.
- Trennen im Profil widerruft den Zugang bei Strava (`/oauth/revoke`) und löscht sofort alle Strava-Daten zum Mitglied; die Karte bestätigt die Löschung. Widerruft das Mitglied den Zugang in Strava, merkt Gymora das beim nächsten Senden (Token wird abgelehnt) oder über den Webhook und löscht ebenfalls.
- Webhook (optional, empfohlen): `STRAVA_WEBHOOK_VERIFY_TOKEN` setzen und einmal die Subscription anlegen:

```bash
curl -X POST https://www.strava.com/api/v3/push_subscriptions -F client_id=<STRAVA_CLIENT_ID> -F client_secret=<STRAVA_CLIENT_SECRET> -F callback_url=https://<adresse-der-web-app>/api/strava/webhook -F verify_token=<STRAVA_WEBHOOK_VERIFY_TOKEN>
```

- Strava-Bedingungen (API Agreement und API Policy, gültig ab 1. Juni 2026, geprüft am 18.12.2026): Hochladen von Aktivitäten ist ausdrücklich erlaubt. Eine neue Strava-App kann nur ihren Entwickler verbinden; im API-Dashboard lässt sie sich selbst auf 10 Mitglieder erweitern, mehr nur nach einer Prüfung durch Strava (Screenshots der Verbindung und aller Stellen mit Strava-Daten). Apps in der Standard-Stufe brauchen ein aktives Strava-Abo des Entwicklers oder bestimmter Nutzer, wie auf der Strava-Entwicklerseite veröffentlicht. Der Strava-Export darf Mitglieder nichts kosten. Strava-Name und Logos nur nach den Brand Guidelines: offizieller Button «Connect with Strava» (`public/strava/`), Link-Text «View on Strava», Hinweis «Compatible with Strava», nie im App-Namen oder Icon. Pressemitteilungen mit Bezug auf Strava nur mit Zustimmung von Strava.

## Datenschutzhinweis

`/privacy` beschreibt alle Bearbeitungen der Website, der Mitglieder-App und der Studio-Portale nach DSG (und DSGVO für Personen in der EU): Konto, Zahlung, Check-ins und Rewards, Live Floor, Kamera-Coach, Trainings-Export, Strava, Partner-Studios, Kamera-Paket, Akquise, Auftragsbearbeiter, Bekanntgabe ins Ausland, Aufbewahrung und Rechte. Firmenangaben und Regionen stehen in `lib/legal.ts`. Die dort genannte E-Mail-Adresse muss Mails empfangen. Bei einer neuen Datenbearbeitung oder einem neuen Dienstleister den Hinweis und `PRIVACY_UPDATED` anpassen. Vor dem öffentlichen Start rechtlich prüfen lassen.

## Studio-Abrechnung

Admin → Auszahlungen rechnet jeden Monat ab, was die Partner-Studios erhalten (Migration `0035_studio_payouts.sql`).

- **Topf:** 60 % der verfügbaren Einnahmen des Monats. Verfügbar = Abo-Zahlungen (nach Guthaben-Abzug) minus Rückerstattungen, MWST und Stripe-Gebühren, gelesen aus den Stripe-Kontobewegungen. Kamera-Pakete zählen nicht mit.
- **Pro Besuch:** CHF 5, solange der Topf reicht. Reicht er nicht, erhalten alle Studios für alle Besuche des Monats gleich viel weniger, auf den Rappen abgerundet. Gymora schuldet nie mehr, als hereinkam. Beide Werte sind im Admin einstellbar.
- **Gültiger Besuch:** ausgecheckt, Mindestdauer erreicht, nicht auffällig, höchstens einer pro Mitglied und Kalendertag (Schweizer Zeit). Test-Gym und Prüfer-Konten zählen nicht. Wird ein Besuch erst nach dem Abschluss freigegeben, zählt er im nächsten offenen Monat.
- **Rewards der Mitglieder** (CHF 5 pro gültigem Trainingstag) hängen nicht vom Topf ab.
- **Ablauf:** Nach Monatsende prüfen, «Monat abschliessen», jedem Studio den Betrag im E-Banking überweisen, danach die Auszahlung als überwiesen markieren. Die App überweist nichts selbst und speichert keine IBAN. Der letzte Monat lässt sich zurücknehmen, solange nichts als überwiesen markiert ist.
- **Offen:** MWST auf der Vergütung der Studios (Treuhänder). Beträge erst nach dieser Klärung öffentlich nennen.

## AGB und Impressum

- `/agb` gilt für Mitglieder (Partner-Studios haben eigene Verträge), `/impressum` nennt Firma, Anschrift, E-Mail und UID. Beide sind auf Startseite, Login und im Mitgliederprofil verlinkt.
- Die AGB beschreiben, was die App tut. Wer eine Regel in der App ändert (Mindestdauer, Guthaben, Kündigung, Zahlung), passt den Text an und setzt in `lib/legal.ts` `TERMS_VERSION` und `TERMS_UPDATED` neu. Änderungen an Preis, Guthabenregeln oder AGB kündigt Gymora bestehenden Mitgliedern mindestens 30 Tage vorher per E-Mail an (Ziffer 13); das geschieht von Hand.
- Vor dem Bezahlen akzeptieren Mitglieder die AGB und geben an, ob sie volljährig sind oder mit 16 oder 17 die Zustimmung der gesetzlichen Vertretung haben. Beides steht in Stripe in den Metadaten des Abos (`terms_version`, `age_statement`).
- `TERMS_DRAFT` zeigt auf der Seite einen Entwurfshinweis. Erst nach der rechtlichen Prüfung auf `false` setzen.
- Guthaben nach Abo-Ende: Migration `0034_balance_expiry.sql` lässt es 12 Monate nach dem Ende des letzten Abos als Gegenbuchung verfallen (`reference_type = 'balance_expiry'`). Das erledigt `/api/cron/member-mails`. Bei laufendem Abo verfällt nichts. Test: `supabase/tests/balance_expiry_rollback.sql`.

## Konto löschen

Google Play und der App Store verlangen, dass Mitglieder ihr Konto in der App löschen können und dass es dafür eine Webseite gibt. Beides ist eingebaut: die Karte «Konto löschen» im Mitgliederprofil und die öffentliche Seite `/konto-loeschen` (ohne Login, diese Adresse in der Play Console und in App Store Connect eintragen).

- Migration `0025_account_deletion.sql`: Spalte `profiles.deleted_at` sowie `account_deletion_status` und `account_delete_member`, beide nur für den Service-Role-Schlüssel. Test: `supabase/tests/account_deletion_rollback.sql` (rollt alles zurück).
- Ablauf in `DELETE /api/account` (Bestätigung durch Eintippen von `LÖSCHEN`): zuerst das Stripe-Abo auf `cancel_at_period_end` setzen (bei einem Fehler wird nichts gelöscht), dann Strava trennen, dann die Daten in der Datenbank löschen, zuletzt das Login (Supabase Auth, Soft Delete: E-Mail, Identitäten und Sessions weg) und abmelden. Ein zweiter Aufruf nach einem Abbruch macht dort weiter.
- Gelöscht: Name, E-Mail (ersetzt durch `deleted-<id>@deleted.invalid`), Profilbild, Login, Mitteilungen, Trainingsserien, Betrugsereignisse, Kamera-Coach-Einwilligung und -Sitzungen, Export-Einwilligungen, Strava-Daten, Studio-Team-Zuordnungen und Standortangaben der Check-ins.
- Ohne Name und E-Mail aufbewahrt (Buchhaltung, Abrechnung mit den Studios, Aufbewahrungspflichten): Abo, Check-ins, Rewards und das Guthabenbuch. Ein offenes Guthaben verfällt nach ausdrücklicher Bestätigung als Gegenbuchung (`adjustment`, `reference_type = 'account_deletion'`); offene und zurückgehaltene Rewards werden storniert, ein laufendes Training endet ohne Reward.
- Das Abo läuft bis zum Periodenende und wird nicht verlängert; der Stripe-Webhook findet die Mitgliedschaft weiterhin und setzt sie am Ende auf beendet.
- Konten von Studio-Inhabern, Studio-Teams und Admins löscht ein Gymora-Admin von Hand (die API antwortet mit `role_not_supported`).

## Prüfer-Zugang für Google Play und App Store

Prüfer von Google und Apple sind nicht in einem Gym. Damit sie trotzdem in der App ein- und auschecken können, gibt es ein Test-Gym und Prüfer-Konten. Migration `0026_review_access.sql` einspielen (mehrfach ausführbar). Datenbanktest: `supabase/tests/review_access_rollback.sql`.

- **Kurzcode für alle Studios:** Neben dem QR-Code am Empfang (`/gym/qr`) steht ein 8-stelliger Code (z. B. `K7P4-QX9M`, ohne 0, 1, I und O), der mit dem QR-Code wechselt. Mitglieder tippen ihn unter «Trainings» ein, gross oder klein, mit oder ohne Bindestrich; der lange QR-Code funktioniert weiter. Falsche Kurzcodes zählen pro Mitglied: nach 10 Fehlversuchen in 15 Minuten heisst es warten (`too_many_attempts`). Vor der Migration zeigt `/gym/qr` nur den QR-Code.
- **Test-Gym:** `gyms.is_test` ist nur für Prüfer-Konten und Admins sichtbar, und nur sie können dort einchecken. Prüfer-Konten stehen in `review_accounts` (kein Zugriff für Mitglieder).
- **Prüfer-Karte:** Ein Prüfer-Konto sieht unter «Trainings» oben den aktuellen Code des Test-Gyms (`POST /api/review/checkin-code`, jede Minute neu) und kann ihn mit «Code einsetzen» übernehmen. Für alle anderen Mitglieder bleibt die Karte unsichtbar.

So einrichten (einmal, auf der produktiven Datenbank, ohne Reset und ohne `seed.sql`):

1. Eine E-Mail-Adresse wählen, deren Posteingang Trifti selbst liest, und damit in der App oder auf der Website ein Mitgliederkonto registrieren, die Adresse bestätigen und ein eigenes starkes Passwort setzen.
2. Im Supabase-SQL-Editor ausführen: `select public.admin_setup_review_access('<adresse>');` Das legt bei Bedarf das Test-Gym «Gymora Testgym» mit einem Standort an und gibt dem Konto ein Jahr Mitgliedschaft im günstigsten aktiven Tarif, ohne Stripe (anderer Tarif: dessen ID als zweites Argument).
3. Mit dem Prüfer-Konto anmelden und unter «Trainings» prüfen, dass die Karte «Prüfer-Zugang» mit Code erscheint; einmal ein- und auschecken.
4. Adresse und Passwort in der Play Console unter «App-Zugriff» und in App Store Connect unter «Anmeldeinformationen» eintragen, dazu den Hinweistext aus dem Store-Texte-Dokument.
5. Nach jeder Prüfung nachsehen, ob das Konto noch besteht: Prüfer testen oft die Kontolöschung. Ein gelöschtes Konto verliert den Prüfer-Zugang; dann mit einer neuen Adresse wiederholen. Entfernen: `select public.admin_remove_review_access('<adresse>');` (beendet nur die Mitgliedschaft, die die Einrichtung angelegt hat).

Trainings und Rewards des Prüfer-Kontos sind Testdaten und erscheinen bei den Admins unter Rewards und Analytics. Ein Training unter der Mindestdauer des Tarifs endet ohne Reward.

## Prüfung

```sh
npm test
NEXT_DIST_DIR=.next-build npm run build
```

GitHub prüft dasselbe automatisch bei jedem Pull Request und auf `main` (`.github/workflows/ci.yml`): Typen, Lint, Tests, Produktions-Build und Datenbank. `npm run test:sql` spielt alle Migrationen in eine frische Wegwerf-Datenbank eines lokalen PostgreSQL ein und führt alle Tests aus `supabase/tests` aus; andere Server lehnt das Skript ab. Damit ein roter Lauf das Mergen verhindert, in GitHub unter Settings → Branches eine Regel für `main` mit den fünf CI-Prüfungen als Pflicht anlegen.

`supabase/tests/onboarding_rollback.sql` und `plans_rollback.sql` prüfen die neuen Verwaltungsfunktionen und rollen sämtliche Teständerungen zurück. `portal_queries.sql` prüft die existierenden Datenprojektionen. Das ersetzt keine vollständigen Multi-Tenant-, Browser- oder Finanztests.

## Vercel

Bestehendes Projekt `payfit`, produktive URL https://payfit-iota.vercel.app.

```sh
vercel whoami
vercel deploy --prod
```

Production- und Preview-Variablen separat konfigurieren. Serverseitige Schlüssel niemals mit `NEXT_PUBLIC_` beginnen lassen. Auth-Rückkehradressen und Stripe-Webhooks an die tatsächliche Zielumgebung anpassen. GitHub-Autodeploy ist noch nicht bestätigt.

## Akquise & Leads

Unter `/admin/leads` verwaltet ein Plattformadministrator potenzielle Partner-Gyms. Die Seite bietet regionale Suchlinks für Google Maps, Instagram, Facebook, LinkedIn und die Websuche, manuelle Kontakterfassung, Status, Wiedervorlagen, gefilterten CSV-Export und bearbeitbare E-Mail-/Social-Media-Entwürfe. Kein automatischer Import oder Versand; ein geöffneter Entwurf wird nicht als versendet markiert.

Für die Live-Speicherung wird `supabase/migrations/0011_acquisition_leads.sql` benötigt. Die Migration ist lokal gegen alle vorherigen Migrationen geprüft, aber noch nicht in der verknüpften Cloud-Datenbank angewendet: Der aktuelle CLI-Zugang meldet fehlende Rechte. Erst den berechtigten Projektzugang herstellen und den Remote-Migrationsstand prüfen, dann die Migration einspielen und die neue App-Version veröffentlichen. Keine bestehenden Migrationen blind erneut ausführen.

Die Vorführung verwendet nur flüchtige, fiktive Daten. Beim Wechsel zwischen Vorführung und Live-Modus wird der Arbeitsbereich zurückgesetzt. Abgeschlossene oder gesperrte Leads erhalten keine Nachrichtenvorlagen. Live-Änderungen werden mit einem Versionsvergleich gespeichert und im Audit-Protokoll erfasst; Mitglieder und Gym-Partner haben keinen Zugriff auf Leads. Namensgleiche Fitnesscenter im selben Ort werden als Dubletten abgewiesen; bei mehreren Filialen den Standort im Namen ergänzen.

`tests/leads.test.ts` prüft Validierung, API-Rechte, Konflikte und Export. `supabase/tests/leads_rollback.sql` prüft die Datenbankrechte und Kontaktverwaltung mit Testdaten und Rollback ausschließlich in einer wegwerfbaren Testdatenbank.

## Gymora-Stadt

`/stadt` ist eine echte Strasse im Kreis 4 zum Durchlaufen und Durchfahren mit dem Velo, mit Passanten und Verkehr. Startseite und Fusszeile verlinken sie, die Startseite lädt dafür nur ein Bild.
Der Server liefert nur Dateien (rund 2 MB, erst nach dem Antippen). Gezeichnet und gerechnet wird auf dem Gerät des Besuchers, mit three.js über WebGL 2.
`lib/city/quality.ts` misst die Zeit zwischen zwei Bildern und wählt eine von vier Stufen. Gesendet wird nichts.
Autos (`cars.ts`) und Passanten (`crowd.ts`) laufen auf geschlossenen Runden um die Häuserblöcke (`lanes.ts`). Autos bremsen für alle, die in der Spur stehen, Passanten weichen aus. Das Velo steckt in `bike.ts`, die Körperhaltung in `rig.ts`. Die Daten entstehen mit `tools/stadt`.

Studios stehen in `lib/city/places.ts`, ihre Schaufenster baut `studio.ts`. Das Beispielstudio ist erfunden und überall so beschriftet; ein echtes Studio kommt erst mit Name hinein, wenn es schriftlich zugesagt hat. Die Tür führt in den 360°-Rundgang (`?ab=beispiel` geht danach vor der Tür weiter), der Schluss auf die Warteliste mit der Herkunft «…-stadt» und vorgewähltem Quartier.
Die Lichtsäule am Helvetiaplatz zeigt die bestätigten Wünsche für 8004, erst ab fünf (`wishes.ts`, höchstens einmal pro Stunde gezählt). Unter der Stadt steht dasselbe als Text (`components/city/city-list.tsx`), auch für Geräte ohne 3D. Mit `?messen` in der Adresse erscheinen die Bilder pro Sekunde.

Die Bilder der Startseite (`sprung`) und der Link-Vorschau (`breit`) sowie der Film für Instagram kommen aus derselben Strasse: `node tools/stadt/film.cjs <einstellung> <ordner>` zeichnet, `sh tools/stadt/schnitt.sh <ordner> film.mp4` setzt Texte und Ton dazu. Kamera in `film-kamera.js`, Texte und Längen in `film.json`. Der fertige Film liegt nicht im Repository.

Der Film zur Fadenjagd zeigt echte Runden echter Tage, gefahren vom Testfahrer: `node tools/stadt/film.cjs all <ordner> --buch=jagd` zeichnet die Szenen und schreibt Faden, Punkte und Ereignisse mit, `sh tools/stadt/jagd-schnitt.sh <ordner> <ziel>` macht daraus drei Fassungen, die sich nur in den ersten 1,8 Sekunden unterscheiden. Für die nächste Folge in `jagd.json` Tag, Etappe, Stelle und Titel ändern; Kamera in `jagd-kamera.js`. Alle Schnitte liegen auf 100 Schlägen pro Minute, also auf Vielfachen von 0,6 Sekunden.

### Fadenjagd

Das Spiel in derselben Strasse. Das Velo fährt von selbst, man lenkt, hüpft und bremst. Grüne Lichter füllen den Faden; ist er leer, ist die Runde vorbei. Fünf Etappen, nach den ersten vier ein Geschenk zur Wahl, rund zweieinhalb Minuten. Der Tag bestimmt, was wo liegt: Am selben Tag spielen alle dieselbe Strasse.

- **Starten:** `npm run dev`, `/stadt` öffnen, «Fadenjagd spielen».
- **Handy:** Daumen nach links oder rechts schieben lenkt, kurz tippen hüpft, nach unten ziehen bremst.
- **Tastatur:** Pfeile oder A, D, S lenken und bremsen, Leertaste hüpft, P oder Esc ist Pause, M schaltet den Ton.

Alle Zahlen zum Ausbalancieren stehen in `lib/city/chase/balance.ts`. Die Regeln (`round.ts`) kennen weder Bild noch Ton; `debris.ts` lässt Gegenstände fallen und liegen, `show.ts` zeichnet, `sound.ts` rechnet die Töne, `chase.ts` verbindet alles mit der Strasse, `components/city/city-chase.tsx` ist die Bedienung. Spiel und Ton laden erst beim Start; ohne Ton läuft alles weiter.
`npx vitest run lib/city/chase` prüft die Regeln und lässt einen Bot (`bot.ts`) ganze Runden fahren, mit `ZEIGEN=1` samt Auswertung. Rekord und Tonwahl liegen nur im Browser (`gymora:fadenjagd`, `gymora:fadenjagd-ton`).

## Fremde Teile

Alle Lizenzen stehen in `THIRD_PARTY.md`.

## Suchmaschinen und Link-Vorschau

Öffentliche Seiten beschreiben sich über `pageMeta` in `lib/site-meta.ts`: Titel, Beschreibung, Originaladresse und Vorschaubild. Eine neue öffentliche Seite kommt dort auch in `PUBLIC_PATHS` und steht damit in `/sitemap.xml`. Die Bilder in `public/vorschau` und die App-Symbole erzeugt `node tools/vorschau/vorschau.cjs`.
