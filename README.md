# Gymora — Reverse Gym Membership Platform

Next.js + Supabase, betrieben von Trifti GmbH. Die vollständige Abnahmeliste steht in [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md). Die Anwendung ist noch nicht vollständig produktionsreif.

## Lokal starten

```sh
npm install
npm run dev -- --port 3001
```

Variablen anhand von `.env.example` lokal in `.env.local` konfigurieren. Keine Geheimnisse committen. `NEXT_PUBLIC_DEMO_MODE=false` verwenden. Alle Portale benötigen ein echtes Supabase-Konto; Adminrechte werden serverseitig geprüft. Die Admin-Vorführung enthält ausdrücklich fiktive Daten und ersetzt keine Live-Funktionen.

## Datenbank

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Vor dem Push Projektzuordnung prüfen. Niemals einen Reset oder das Entwicklungsskript `supabase/seed.sql` auf der produktiven Datenbank ausführen. Der Seed enthält öffentlich bekannte Testpasswörter und ist nur für wegwerfbare lokale Entwicklungsdatenbanken geeignet.

## Aktuelle Verwaltungsfunktionen

- Admin → Gyms → Live-Daten: Gym-Wizard, atomare Speicherung mit Hauptstandort und Audit, Status „In Prüfung“.
- Admin → Members → Live-Daten: Einladungs-Wizard. Benötigt `SUPABASE_SERVICE_ROLE_KEY` ausschliesslich serverseitig. Rückkehradresse `/auth/invite` in Supabase erlauben; E-Mail-Zustellung und vollständigen Einladungsablauf vor Freigabe testen.
- Admin → Memberships → Live-Daten: Tarife erstellen/bearbeiten. Laufende Trainings behalten ihre gespeicherte Mindestdauer. Änderungen betreffen künftige Check-ins bestehender Mitglieder; Tarifdeaktivierung verhindert solche Check-ins. Verknüpfte Stripe-Preise nicht hier umstellen.
- Mitglied → Profil: eigenen Namen und Kontosprache bearbeiten.
- Mitglied → Aktivität: Zugangscode und Checkout; Kamerascanner noch offen.

## Stripe

Checkout und signierte, idempotente Webhook-Verarbeitung sind angelegt, aber noch nicht vollständig abgenommen. Benötigt werden Testschlüssel, Webhook-Secret und zugeordnete wiederkehrende Stripe-Preise in den Tarifen. Connect-Auszahlungen und weitere Billing-Abläufe sind noch offen. Keine echten Zahlungen zum Testen verwenden.

## Prüfung

```sh
npm test
NEXT_DIST_DIR=.next-build npm run build
```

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
