"use client";
import { useState } from "react";

type Directory = { title: string; note: string; columns: string[]; rows: string[][] };
const directories: Record<string, Directory> = {
  gyms: { title: "Partner-Gyms", note: "Fiktive Partner und Bewerbungen für deine Präsentation.", columns: ["Gym", "Standort", "Status", "Mitglieder"], rows: [["Urban Athletics", "Zürich", "Aktiv", "342"], ["FORM Studio", "Zürich", "Aktiv", "186"], ["Momentum Club", "Basel", "In Prüfung", "—"]] },
  members: { title: "Mitglieder", note: "Beispielkonten, keine echten personenbezogenen Daten.", columns: ["Name", "Tarif", "Trainings", "Status"], rows: [["Alex Morgan", "Monthly", "14", "Aktiv"], ["Noah Steiner", "Flex", "8", "Aktiv"], ["Sofia Keller", "Monthly", "11", "Training läuft"]] },
  memberships: { title: "Tarife & Reward-Regeln", note: "Beispielkonfiguration. Änderungen an echten Tarifen sind hier nicht möglich.", columns: ["Tarif", "Monatspreis", "Reward / Tag", "Monatslimit", "Mindestdauer"], rows: [["Monthly", "CHF 150", "CHF 5", "CHF 150", "45 Minuten"], ["Flex", "CHF 99", "CHF 3", "CHF 99", "45 Minuten"], ["Plus", "CHF 189", "CHF 6", "CHF 189", "45 Minuten"]] },
  rewards: { title: "Rewards", note: "Vorgemerkt beim Check-in, Freigabe erst nach gültigem Checkout. Fiktive Einträge.", columns: ["Mitglied", "Gym", "Betrag", "Status"], rows: [["Alex Morgan", "Urban Athletics", "CHF 5", "Freigegeben"], ["Sofia Keller", "FORM Studio", "CHF 5", "Vorgemerkt"], ["Noah Steiner", "Urban Athletics", "CHF 3", "In Prüfung"]] },
  payments: { title: "Zahlungen", note: "Beispielansicht. Stripe-Zahlungen sind noch nicht aktiv.", columns: ["Referenz", "Tarif", "Betrag", "Status"], rows: [["DEMO-001", "Monthly", "CHF 150", "Bezahlt (Beispiel)"], ["DEMO-002", "Flex", "CHF 99", "Offen (Beispiel)"]] },
  payouts: { title: "Gym-Abrechnungen", note: "Keine Auszahlung wird ausgelöst. Beträge dienen ausschliesslich der Vorführung.", columns: ["Gym", "Periode", "Betrag", "Status"], rows: [["Urban Athletics", "Beispielmonat", "CHF 31’150", "Vorschau"], ["FORM Studio", "Beispielmonat", "CHF 12’480", "Vorschau"]] },
  revenue: { title: "Umsatzübersicht", note: "Fiktive Abrechnung eines Beispielmonats.", columns: ["Position", "Betrag"], rows: [["Mitgliedsumsatz", "CHF 42’500"], ["Rewards", "− CHF 6’250"], ["Plattformgebühr", "− CHF 5’100"], ["Gym-Anteil", "CHF 31’150"]] },
  fraud: { title: "Prüffälle", note: "Beispielszenarien der serverseitigen Reward-Prüfung.", columns: ["Fall", "Grund", "Reward", "Status"], rows: [["DEMO-F01", "Checkout mit Code eines anderen Standorts", "Kein Reward", "Abgewiesen"], ["DEMO-F02", "Tageslimit erreicht", "Kein zusätzlicher Reward", "Abgewiesen"], ["DEMO-F03", "Ungewöhnlicher Standort", "Zurückgehalten", "Prüfung"]] },
  analytics: { title: "Trainingsanalyse", note: "Beispieldaten zur regelmässigen Nutzung, keine gemessenen Gesundheitswerte.", columns: ["Zeitraum", "Trainings", "Aktive Mitglieder", "Ø Dauer"], rows: [["Woche 1", "324", "146", "58 Minuten"], ["Woche 2", "368", "158", "61 Minuten"], ["Woche 3", "412", "172", "59 Minuten"]] },
  checkins: { title: "Check-ins & Aufenthalt", note: "Beispielsitzungen. Erst ein gültiger Checkout kann einen Reward freigeben.", columns: ["Mitglied", "Gym", "Dauer", "Status"], rows: [["Alex Morgan", "Urban Athletics", "62 Minuten", "Abgeschlossen"], ["Sofia Keller", "Urban Athletics", "23 Minuten", "Training läuft"], ["Noah Steiner", "Urban Athletics", "18 Minuten", "Kein Reward (unter 45 Minuten)"]] },
  profile: { title: "Gym-Profil", note: "Vorführprofil eines fiktiven Partners.", columns: ["Angabe", "Wert"], rows: [["Name", "Urban Athletics"], ["Adresse", "Badenerstrasse 50, Zürich"], ["Öffnungszeiten", "Mo–Fr 06:00–22:00"], ["Angebot", "Krafttraining · Cardio · Sauna"]] },
  settings: { title: "Einstellungen & Regeln", note: "Vorführkonfiguration, nicht die verifizierte Live-Konfiguration. Keine Speicherung in Supabase.", columns: ["Bereich", "Beispielregel"], rows: [["Mindestaufenthalt", "45 Minuten pro Training"], ["Tageslimit", "Maximal ein Geld-Reward pro Tag"], ["Monatslimit", "Gemäss Mitgliedschaftstarif"], ["Zeitprüfung", "Serverzeit; Checkout nur mit aktuellem QR-Code des Standorts"], ["Offene Trainings", "Enden nach 5 Stunden ohne Reward"], ["Zugriff", "Mitglied · Gym · Plattform-Admin"], ["Zahlungen", "In der Vorführung deaktiviert"]] },
};

export function DemoDirectory({ section }: { section: string }) {
  const [search, setSearch] = useState("");
  const view = directories[section];
  if (!view) return <div className="portal-content"><h2>Bereich nicht gefunden</h2></div>;
  const rows = view.rows.filter(row => row.join(" ").toLowerCase().includes(search.toLowerCase()));
  return <div className="portal-content"><section className="portal-intro"><p className="eyebrow">GYMORA · VORFÜHRUNG</p><h2>{view.title}</h2><p>{view.note}</p></section>
    <section className="portal-card"><div className="portal-tools"><label>Einträge suchen<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={view.title} /></label><span>{rows.length} Beispiele</span></div>
    <div className="portal-table-wrap"><table className="portal-table"><thead><tr>{view.columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody></table></div>
    {!rows.length && <p role="status">Keine passenden Beispiele. Passe den Suchbegriff an.</p>}</section>
  </div>;
}
