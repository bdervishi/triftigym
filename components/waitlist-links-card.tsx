"use client";
import { useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { Card, Segmented } from "@/components/portal/ui";
import { channelName } from "@/lib/domain/waitlist";
import { downloadBlob } from "@/lib/download";
import { SITE_URL } from "@/lib/site-meta";

const IDEAS = ["WhatsApp", "Instagram", "LinkedIn", "Reddit", "Flyer"];

/** One link per channel, so the table shows where the entries come from. */
export function WaitlistLinksCard() {
  const [channel, setChannel] = useState("WhatsApp");
  const [page, setPage] = useState<"warteliste" | "spiel" | "stadt" | "rechner" | "start">("warteliste");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const name = channelName(channel);
  const url = `${SITE_URL}/${page === "start" ? "" : page}${name ? `?von=${name}` : ""}`;
  async function copy() {
    setError("");
    try { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 3000); }
    catch { setError("Kopieren war nicht möglich. Markiere den Link und kopiere ihn von Hand."); }
  }
  async function saveQr() {
    setError("");
    try {
      const { default: QRCode } = await import("qrcode");
      const svg = await QRCode.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M", color: { dark: "#141b17", light: "#ffffff" } });
      downloadBlob(new Blob([svg], { type: "image/svg+xml" }), `gymora-${page}-${name || "direkt"}.svg`);
    } catch { setError("Der QR-Code konnte nicht erstellt werden."); }
  }
  return <Card title="Link für einen Kanal" className="wa-links">
    <div className="wa-links-form">
      <label>Wo teilst du ihn?<input value={channel} maxLength={40} placeholder="z. B. Laufgruppe Wiedikon" onChange={event => { setChannel(event.target.value); setCopied(false); }} /></label>
      <div className="wa-links-ideas" role="group" aria-label="Vorschläge">{IDEAS.map(idea => <button key={idea} type="button" aria-pressed={channelName(idea) === name} onClick={() => { setChannel(idea); setCopied(false); }}>{idea}</button>)}</div>
      <Segmented label="Seite" value={page} onChange={value => { setPage(value); setCopied(false); }} options={[{ value: "warteliste", label: "Warteliste" }, { value: "spiel", label: "Spiel" }, { value: "stadt", label: "Stadt" }, { value: "rechner", label: "Rechner" }, { value: "start", label: "Startseite" }]} />
    </div>
    <p className="wa-links-url"><code>{url}</code></p>
    {page === "start" && <p className="ui-muted">Gezählt wird, wer von der Startseite weiter zur Warteliste oder zum Rechner geht.</p>}
    {page === "spiel" && <p className="ui-muted">Gespielt wird ohne Anmeldung und ohne Zählung. Wer sich danach einträgt, steht unten mit der Herkunft «{name ? `${name}-spiel` : "spiel"}».</p>}
    {page === "stadt" && <p className="ui-muted">Der Lauf selbst wird nicht gezählt. Wer sich danach einträgt, steht unten mit der Herkunft «{name ? `${name}-stadt` : "stadt"}».</p>}
    <div className="ui-actions">
      <button type="button" className="ui-btn ui-btn-primary" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Kopiert" : "Link kopieren"}</button>
      <button type="button" className="ui-btn ui-btn-ghost" onClick={() => void saveQr()}><QrCode size={16} />QR-Code speichern</button>
    </div>
    <span role="status" className="sr-only">{copied ? "Link kopiert" : ""}</span>
    {error && <p role="alert" className="ui-error-text">{error}</p>}
  </Card>;
}
