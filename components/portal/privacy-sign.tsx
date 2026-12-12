"use client";

import { useEffect, useState } from "react";
import { Printer } from "lucide-react";

const FIELDS_KEY = "gymora.sign.fields";
type Fields = { address: string; contact: string; policy: string };

/**
 * Notice for the entrance and the training floor. Template only: the studio is the controller
 * and has the final text checked (Switzerland: nDSG, EU members/visitors: DSGVO).
 */
export function PrivacySign({ gymName, city }: { gymName: string; city: string }) {
  const [fields, setFields] = useState<Fields>({ address: city, contact: "", policy: "" });
  useEffect(() => {
    try { const stored = window.localStorage.getItem(FIELDS_KEY); if (stored) setFields(current => ({ ...current, ...JSON.parse(stored) })); } catch { /* storage blocked */ }
  }, []);
  function update(key: keyof Fields, value: string) {
    setFields(current => {
      const next = { ...current, [key]: value };
      try { window.localStorage.setItem(FIELDS_KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
  }
  function print() {
    document.body.classList.add("ui-print-sign");
    const done = () => { document.body.classList.remove("ui-print-sign"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    window.print();
  }
  const blank = (value: string, placeholder: string) => value.trim() || <span className="zx-sign-blank">{placeholder}</span>;
  return <div className="zx-sign-wrap">
    <div className="zx-sign-fields">
      <p className="ui-note">Vorlage, keine Rechtsberatung. Das Studio ist für die Kamera verantwortlich: Text vor dem Aushang prüfen lassen (Schweiz: nDSG, bei EU-Bezug: DSGVO) und in der Datenschutzerklärung ergänzen.</p>
      <label>Adresse des Studios<input value={fields.address} onChange={event => update("address", event.target.value)} placeholder="Strasse, PLZ Ort" /></label>
      <label>Kontakt für Datenschutzfragen<input value={fields.contact} onChange={event => update("contact", event.target.value)} placeholder="E-Mail oder Telefon" /></label>
      <label>Link zur Datenschutzerklärung<input value={fields.policy} onChange={event => update("policy", event.target.value)} placeholder="www.studio.ch/datenschutz" /></label>
      <button type="button" className="ui-btn ui-btn-primary" onClick={print}><Printer size={16} /> Drucken (A4)</button>
    </div>
    <article className="zx-sign" aria-label="Vorschau Hinweisschild">
      <header><span className="zx-sign-icon" aria-hidden="true">◉</span><div><small>Hinweis</small><h3>Kameragestützte Geräteanzeige</h3></div></header>
      <p className="zx-sign-lead">In diesem Studio erkennen Kameras, <b>welche Trainingsgeräte gerade frei oder belegt sind</b>.</p>
      <ul>
        <li><b>Nur Zahlen, keine Personen.</b> Grundsätzlich wird nur ausgewertet, ob sich jemand in der Zone eines Geräts befindet.</li>
        <li><b>Keine Gesichtserkennung, keine Aufzeichnung.</b> Die Bilder werden im Studio verarbeitet und sofort verworfen. Es werden keine Videos gespeichert.</li>
        <li><b>Gespeichert werden nur anonyme Zeiten pro Gerät</b>, z. B. „Laufband 3: 18:05–18:32 belegt“.</li>
        <li><b>Zweck:</b> freie Geräte anzeigen, Wartezeiten verkürzen und die Ausstattung planen.</li>
        <li><b>Freiwillig: Wiederholungen zählen.</b> Nur wenn ein Mitglied in der App eingewilligt und selbst einen Satz gestartet hat, wertet die Kamera an diesem Gerät dessen Gelenkwinkel aus. Auch dann werden nur Zahlen gespeichert, sichtbar nur für das Mitglied.</li>
      </ul>
      <footer>
        <p><b>Verantwortlich:</b> {gymName}, {blank(fields.address, "Adresse")}</p>
        <p><b>Fragen zum Datenschutz:</b> {blank(fields.contact, "Kontakt")}</p>
        <p><b>Mehr dazu:</b> {blank(fields.policy, "Link zur Datenschutzerklärung")}</p>
      </footer>
    </article>
  </div>;
}
