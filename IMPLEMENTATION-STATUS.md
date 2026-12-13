# Abgleich mit dem ursprünglichen Master-Prompt

Stand: 9. September 2026. Dies ist eine Abnahmeliste, keine Behauptung vollständiger Umsetzung.

## Implementiert, mit eingeschränktem Prüfumfang

- Supabase Auth, serverseitige Portalrollen und RLS. Persönlicher Admin eingerichtet.
- Relationales Schema, migrationsbasierte Einrichtung, Ledger-basierte Reward-Buchung.
- Gym-Wizard: Gym + erster Standort + Audit in einer Transaktion; Wiederholschutz und Admin-Grenze mit Rollback-Test geprüft.
- Mitglieder-Wizard: Einladungs-API und Passwort-Einrichtung. Noch KEIN erfolgreicher Einladungs-End-to-End-Test; Serverschlüssel fehlt.
- Tarifverwaltung: Preis, Reward, Monatslimit, Mindestdauer, Währung, Aktivierung; Audit und konkurrierende Änderungen berücksichtigt. Ein Geld-Reward pro Tag bleibt derzeit feste Sicherheitsregel.
- Check-in/Checkout-RPC: QR-Tokenprüfung bei Check-in und Checkout (gleicher Standort), Mitgliedschaft, Monatsbudget, Tageslimit, gespeicherte Mindestdauer, Ledger. Zu kurze Trainings verfallen ohne Prüffall, offene Trainings enden nach 5 Stunden ohne Reward, kein zweiter offener Check-in (Datenbanktest `reward_gaps_rollback.sql`).
- Gym-QR-Anzeige (`/gym/qr`): rotierende Codes je Standort mit 60 Sekunden Übergangszeit, Vollbild; Scan per Handykamera öffnet den Check-in mit eingesetztem Code. Lokal mit Datenbanktest geprüft, noch nicht mit echten Geräten im Gym.
- Abo-Buchung: Stripe-Preis-Verknüpfung durch Admin (bei Stripe geprüft), Tarifwahl und Checkout für Mitglieder, Schutz vor Zweitabo. Noch nicht mit Stripe-Testkonto end-to-end geprüft.
- Live Floor (freie Geräte): Kamera-Worker übersteht Netzwerk-, Server- und Kameraausfälle (Hintergrund-Versand mit Backoff, Stream-Neuverbindung, nur neuestes Bild wird ausgewertet); Logik-Tests `live-floor-worker/test_occupancy.py`, lokal mit Testvideo und gestörtem Server geprüft, noch nicht mit echter Kamera. Erkennung seit Dezember 2026 mit YOLOX (Apache-2.0, ONNX Runtime) und MediaPipe Pose (Apache-2.0) statt Ultralytics YOLO (AGPL-3.0); Vergleich auf COCO-Bildern im Worker-README: Personenerkennung gleichwertig, Gelenkwinkel gleich genau, aber in 82 % statt 91 % der Bilder vorhanden. Wiederholungszählung beim Pilot mit echten Sätzen prüfen. Mitglieder können nach Studio filtern (Auswahl wird gemerkt).
- Geräte-Auslastung: Statusverlauf je Gerät (Migration 0017), Auswertung mit Heatmap Wochentag × Uhrzeit, Kategorien, Tagesverlauf und Geräteliste für Gym und Admin; Hinweis „meist frei um diese Zeit“ für Mitglieder. Datenbanktest `device_usage_rollback.sql` (Statuswechsel, Kameraausfall, Rechte) lokal bestanden; noch nicht mit echter Kamera über mehrere Tage geprüft.
- Zonen & Kameras (Migration 0018): Zonen-Editor auf dem Kamerastandbild (Rechteck, Vieleck, Eckpunkte ziehen, bearbeiten, löschen), Kameras verwalten, Worker-Schnappschuss `--snapshot`, Höchstdauer pro Gerät mit gelber Ampel „Sollte bald frei werden“ und Timern, Eingangs-Display `/gym/display`, Engpass- und Selten-genutzt-Hinweise in der Auslastung, Hinweisschild-Vorlage. Datenbanktest `live_floor_zones_rollback.sql` lokal bestanden, Oberfläche gegen Mock-Daten geprüft; noch nicht mit echter Kamera abgenommen. Migration 0018 muss in Supabase eingespielt werden.
- Wiederholungen zählen (Migration 0019, Beta): Einwilligung, Satz starten und beenden, Live-Zähler mit Hinweisen (Bewegungsumfang, Tempo, Gleichmässigkeit) für Mitglieder; Worker zählt per Pose-Modell nur bei laufendem Satz und sendet nur Zahlen. Datenbanktest `pose_sessions_rollback.sql`, Worker-Tests `test_pose.py` und API-Tests lokal bestanden. Noch nicht mit echter Kamera abgenommen; Schwellen müssen vor Ort kalibriert werden. Einwilligungstext rechtlich prüfen.
- Kamera-Paket (Migration 0020): Paketvergleich, geprüfte Kameras und Anfrage für Studios (`/gym/kameras`) mit Statusanzeige, Angebot annehmen nur durch Inhaber; Auftragsverwaltung für Admins (`/admin/kamera-auftraege`) mit Angebot, Terminen, internen Notizen, Paketpreisen und Kameraliste; Hinweis auf neue Anfragen bei den Leads. Datenbanktest `camera_orders_rollback.sql` und API-Tests lokal bestanden, Oberfläche gegen Mock-Daten geprüft. Preise sind Platzhalter.
- Kamera-Paket Phase 2 (Migration 0021): Fotos der Fläche (privater Storage-Bucket, signierte URLs, Löschung bei live/storniert), Installateur-Bereich `/installateur` mit Zuteilung durch Admin, Rückmeldungen und Abnahmeprotokoll, Unterschrift des Inhabers setzt live, Monatsgebühr per Stripe Checkout mit eigener Webhook-Weiche, Störungsmeldung per Cron-Endpunkt und GitHub-Workflow mit E-Mail über Resend. Datenbanktest `camera_phase2_rollback.sql` und API-Tests lokal bestanden, Oberfläche gegen Mock-Daten geprüft. Noch nicht mit echtem Stripe-Testkonto, echtem Supabase-Storage, Resend und echter Kamera abgenommen. Migration 0021 muss in Supabase eingespielt werden; GitHub-Secrets `GYMORA_URL` und `CRON_SECRET` setzen. Checkout schlägt 8,1 % MWST auf den Nettopreis (Stripe-Steuersatz, wahlweise Stripe Tax oder ohne MWST über `STRIPE_CAMERA_TAX_MODE`) und verlangt die Rechnungsadresse; mit dem Stripe-Testmodus noch nicht durchgespielt.
- Portalabfragen: Spalten gegen echte DB geprüft. Dies belegt weder sämtliche Rollen-Grenzen noch vollständige Geschäftsabläufe.
- Portal-Oberfläche (Admin, Gym-Partner, Mitglied): einheitliches Design mit Seitenleiste bzw. Mitglieder-App-Navigation, Kennzahlen, Dashboards und Datenansichten mit Suche, Statusfiltern, Sortierung, CSV-Export und Detailansicht; je nach Bereich Tabelle, Karten, Board oder Verlauf (Auswahl wird gemerkt). Status, Beträge und Zeiten auf Deutsch statt Rohwerten. Mit Testdaten in Browser-Screenshots (Desktop und Handy) geprüft, nicht gegen die produktive DB.
- Admins öffnen das Portal jetzt standardmässig mit Live-Daten; die Vorführung ist ein Umschalter in der Admin-Leiste.
- Admin-Vorführung getrennt von Live-Daten. Beispiele werden nicht in die produktive DB geschrieben.
- Reward-Animation in der Vorführung, nicht an Live-Gamification angebunden.

## Noch zu implementieren oder wesentlich zu vervollständigen

1. **Member-Kernablauf:** echte gestaltete Dashboard-KPIs und Wallet-Summen, Rückmeldung nach serverseitiger Rewardfreigabe; Abo-Verwaltung (Kündigung, Zahlungsmittel) über das Stripe-Kundenportal.
2. **Gyms:** Betreiber-/Teamzuweisung, Bearbeitung/Freigabe/Sperrung, vollständiges Partner-Onboarding inklusive Verifikation, Vertragsstatus und Auszahlungsinformationen.
3. **QR:** Test mit echten Geräten am Empfang; Weitergabe eines Codes per Foto innerhalb seiner Gültigkeit (max. 3 Minuten) ist nicht ausgeschlossen.
4. **Marketplace:** echte Detailseiten, Bilder/Storage, Ausstattung, Öffnungszeiten, Bewertungen, Filter, austauschbarer Kartenadapter.
5. **Payments:** Checkout und Webhook-Synchronisation vorhanden (Reihenfolge, Tarifwechsel, neue API-Payloads und Doppel-Abos abgesichert, Migration 0016); vollständige Subscription-, Kundenportal-, Rechnungs-, Kündigungs-, Fehler-, Refund- und Connect/Payout-Abläufe offen bzw. nicht end-to-end getestet.
6. **Admin:** echte KPI-Aggregation, Mitglieder-Sperrung, Membership-Verwaltung, nachvollziehbare manuelle Ledger-Korrekturen, Fraud-Entscheidungen, CMS/Globaleinstellungen.
7. **Rewards:** erweiterte Fraud-Regeln, korrekt berechnete Streaks, Badge-/Challenge-Architektur, dynamische Kampagnen/Off-Peak-Konfiguration.
8. **Notifications:** Ereignisverarbeitung und tatsächliche E-Mail-/Push-Zustellung.
9. **Security:** umfassende tenantübergreifende RLS-Tests, Rate-Limits, Finanzprüfung, Wiederholung/Parallelität.
10. **Produktqualität:** DE/EN durchgängig, Datenschutzexport/Löschworkflow, editierbare Rechtstexte, SEO/öffentliche Gym-Seiten, mobile E2E- und Accessibility-Prüfung, Performance-Messung.
11. **Lieferung:** GitHub-Push und Auto-Deploy-Verbindung sind noch nicht bestätigt; Präsentationen sind noch nicht im ursprünglich gewünschten Umfang ausgebaut.

## Externe Voraussetzungen

- Supabase-Serverschlüssel nur serverseitig, lokal und bei Vercel.
- Stripe-Testkonto, Preise, Webhook-Secret und Connect-Konfiguration; keine Livezahlungen als Test.
- Maps-Zugang nach Anbieterwahl; keine kostenpflichtige Beschaffung ohne Freigabe.
- Verbindliche Betreiber-/Vertrags-/Datenschutzangaben vor öffentlicher Freigabe.

## Abnahme

Nicht als „fertig“ freigeben, bevor Registrierung → Abo → QR → Checkout → Reward → Ledger und Gym-Aufnahme → Prüfung → Betreiberzugriff sowie Admin-Finanzabläufe mit echten Testkonten erfolgreich getestet sind. Zukunftsfunktionen aus Abschnitt 60 sind ausdrücklich NICHT jetzt vollständig zu bauen.
