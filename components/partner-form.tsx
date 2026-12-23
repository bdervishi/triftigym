"use client";
import { errorText } from "@/lib/error-text";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";

export function PartnerForm({ configured }: { configured: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/partners", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...Object.fromEntries(form), consent: form.get("consent") === "on" }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Die Bewerbung konnte nicht gespeichert werden.");
      setReference(body.reference);
    } catch (failure) { setError(errorText(failure, "Bitte prüfe deine Verbindung und versuche es erneut.")); }
    finally { setPending(false); }
  }
  if (reference) return <div className="partner-form" role="status"><CheckCircle2 size={40} /><h3>Bewerbung eingegangen.</h3><p>Deine Angaben wurden gespeichert. Das Gymora-Team kann deine Bewerbung jetzt prüfen.</p><p>Referenz: <strong>{reference}</strong></p><Link className="button button-lime" href="/">Zur Startseite</Link></div>;
  return <form className="partner-form" onSubmit={submit}>
    <h3 style={{ margin: 0, fontSize: 26 }}>Lass uns kennenlernen.</h3>
    {!configured && <p className="form-message" role="status">Entwicklungsvorschau: Die Datenbank ist noch nicht verbunden. Du kannst das Formular ansehen; Bewerbungen werden noch nicht entgegengenommen.</p>}
    <label>Gym / Studio<input name="gymName" required minLength={2} maxLength={120} autoComplete="organization" placeholder="Name deines Studios" /></label>
    <label>Ansprechperson<input name="contactName" required minLength={2} maxLength={120} autoComplete="name" /></label>
    <label>Geschäftliche E-Mail<input name="email" required type="email" maxLength={254} autoComplete="email" /></label>
    <label>Telefon<input name="phone" required type="tel" minLength={6} maxLength={40} autoComplete="tel" /></label>
    <label>Ort<input name="city" required minLength={2} maxLength={120} autoComplete="address-level2" /></label>
    <label>Dein Angebot<select name="gymType" defaultValue="gym"><option value="gym">Fitnessstudio</option><option value="studio">Boutique / Kursstudio</option><option value="functional">Functional Training</option><option value="other">Anderes Angebot</option></select></label>
    <label>Was sollten wir über euch wissen? (optional)<textarea name="message" maxLength={2000} /></label>
    <label className="honeypot" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
    <label className="consent"><input type="checkbox" required name="consent" /><span>Ich habe den <Link href="/privacy" style={{ textDecoration: "underline" }}>Datenschutzhinweis</Link> gelesen und bin mit der Bearbeitung meiner Angaben zur Partneranfrage einverstanden.</span></label>
    {error && <p className="form-message error" role="alert">{error}</p>}
    <button className="button button-lime" disabled={pending || !configured}>{pending ? "Wird gespeichert …" : "Partnerschaft anfragen"}<ArrowUpRight size={19} /></button>
    <p className="fine-print">Mit der Anfrage entsteht kein Vertrag. Konditionen und Freischaltung werden erst nach der Prüfung abgestimmt.</p>
  </form>;
}
