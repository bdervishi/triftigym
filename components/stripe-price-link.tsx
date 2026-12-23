"use client";
import { errorText } from "@/lib/error-text";
import { useEffect, useRef, useState, type FormEvent } from "react";

/** Admin: link a plan to a monthly Stripe price. Only linked, active plans can be booked by members. */
export function StripePriceLink({ planId, priceId, onSaved }: { planId: string; priceId: string | null; onSaved: () => void }) {
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const alert = useRef<HTMLParagraphElement>(null);
  // The form sits at the end of a scrolling drawer: bring the reason into view.
  useEffect(() => { if (message) alert.current?.scrollIntoView({ block: "nearest" }); }, [message]);
  if (priceId) return <p className="fine-print">Mit Stripe verknüpft: <code>{priceId}</code> · online buchbar, sofern aktiv.</p>;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setMessage("");
    try {
      const response = await fetch("/api/admin/plans/stripe-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId, stripePriceId: value.trim() }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Verknüpfung fehlgeschlagen.");
      setValue(""); onSaved();
    } catch (failure) { setMessage(errorText(failure, "Verknüpfung fehlgeschlagen.")); }
    finally { setPending(false); }
  }
  return <form className="stripe-link" onSubmit={save} style={{ display: "grid", gap: 8, marginTop: 10 }}>
    <label>Stripe-Preis-ID (monatlich, gleicher Betrag und gleiche Währung)<input value={value} onChange={event => setValue(event.target.value)} placeholder="price_…" pattern="price_[A-Za-z0-9]{8,100}" required autoComplete="off" /></label>
    <button className="button button-outline button-sm" disabled={pending}>{pending ? "Wird bei Stripe geprüft …" : "Mit Stripe verknüpfen"}</button>
    {message && <p role="alert" ref={alert} className="form-message error">{message}</p>}
    <p className="fine-print">Nicht verknüpft: Mitglieder können diesen Tarif noch nicht buchen. Die Verknüpfung lässt sich hier nicht mehr ändern.</p>
  </form>;
}
