"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, Card, Skeleton } from "@/components/portal/ui";
import { errorText } from "@/lib/error-text";
import { formatDate, formatNumber } from "@/lib/portal/format";
import type { WaitlistNews } from "@/lib/schemas/waitlist-news";

const people = (count: number) => `${formatNumber(count)} ${count === 1 ? "Person" : "Personen"}`;

/** Message to everybody on the waiting list. It can only be sent after a test mail with exactly this text. */
export function WaitlistNewsCard() {
  const [data, setData] = useState<WaitlistNews | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(async (fill = false) => {
    const response = await fetch("/api/admin/waitlist/news", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setData(result);
    if (fill) { setSubject(result.draft?.subject ?? ""); setBody(result.draft?.body ?? ""); }
  }, []);
  useEffect(() => { load(true).catch(failure => setError(errorText(failure, "Die Nachrichten konnten nicht geladen werden."))); }, [load]);
  async function act(action: "test" | "release" | "stop", payload: Record<string, unknown>, done: (result: { to?: string; recipients?: number; heldBack?: number }) => string) {
    setBusy(action); setError(""); setNote("");
    try {
      const response = await fetch("/api/admin/waitlist/news", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error);
      setNote(done(result));
      await load(action === "release");
    } catch (failure) { setError(errorText(failure, "Das hat nicht geklappt. Bitte versuche es noch einmal.")); }
    finally { setBusy(""); }
  }
  if (!data) return <Card title="Nachricht an die Warteliste" className="wa-news">{error ? <p role="alert" className="ui-error-text">{error}</p> : <Skeleton rows={3} />}</Card>;
  const draft = data.draft;
  const tested = Boolean(draft?.testedAt && draft.subject === subject.trim() && draft.body === body.trim());
  const blocked = data.nextAllowed ? `Die nächste Nachricht ist ab ${formatDate(data.nextAllowed)} möglich. Versprochen ist höchstens eine pro Monat.` : !data.confirmed ? "Noch hat niemand seine Adresse bestätigt." : "";
  return <Card title="Nachricht an die Warteliste" className="wa-news">
    <p className="ui-muted">Geht an alle, die ihre Adresse bestätigt haben, zurzeit {people(data.confirmed)}. Absender und Abmeldelink kommen automatisch dazu.</p>
    <form onSubmit={event => { event.preventDefault(); void act("test", { subject, body }, result => `Testmail an ${result.to} verschickt. Lies sie in Ruhe durch, bevor du freigibst.`); }}>
      <label>Betreff<input required minLength={3} maxLength={120} value={subject} onChange={event => setSubject(event.target.value)} placeholder="Zum Beispiel: Das erste Studio ist dabei" /></label>
      <label>Text<textarea required minLength={20} maxLength={5000} rows={9} value={body} onChange={event => setBody(event.target.value)} placeholder={"Hallo\n\n…"} /></label>
      {error && <p role="alert" className="ui-error-text">{error}</p>}
      {note && <p role="status" className="wa-news-note">{note}</p>}
      <div className="ui-actions">
        <button className={`ui-btn ${tested ? "ui-btn-ghost" : "ui-btn-primary"}`} disabled={Boolean(busy)}>{busy === "test" ? "Wird verschickt …" : "Testmail an mich"}</button>
        <button type="button" className={`ui-btn ${tested && !blocked ? "ui-btn-primary" : "ui-btn-ghost"}`} disabled={Boolean(busy) || !tested || Boolean(blocked)} onClick={() => { if (window.confirm(`«${subject.trim()}» jetzt an ${people(data.confirmed)} senden? Verschickte Mails lassen sich nicht zurückholen.`)) void act("release", { id: draft!.id, subject, body }, result => `Freigegeben für ${people(result.recipients ?? 0)}.`); }}>{busy === "release" ? "Wird freigegeben …" : `An ${people(data.confirmed)} senden`}</button>
      </div>
      <p className="ui-muted">{blocked || (tested ? "Dieser Text ist getestet und kann raus. Pro Tag gehen höchstens 100 Mails, der Rest folgt an den nächsten Tagen." : "Senden geht erst, wenn du dir genau diesen Text als Testmail geschickt hast. Dabei wird auch der Entwurf gespeichert.")}</p>
    </form>
    {data.sent.length > 0 && <ul className="wa-news-list">{data.sent.map(item => <li key={item.id}>
      <details><summary><b>{item.subject}</b><small>{formatDate(item.releasedAt)} · {people(item.recipients)}</small></summary><p>{item.body}</p></details>
      <span>{item.open > 0 ? <Badge tone="info">Noch {formatNumber(item.open)} offen</Badge> : item.stoppedAt ? <Badge>Gestoppt</Badge> : <Badge tone="good">Verschickt</Badge>}{item.failed > 0 && <Badge tone="alert">{formatNumber(item.failed)} nicht zugestellt</Badge>}
        {item.open > 0 && <button type="button" className="ui-btn ui-btn-danger" disabled={Boolean(busy)} onClick={() => { if (window.confirm("Versand stoppen? Wer die Mail noch nicht hat, bekommt sie dann nicht mehr.")) void act("stop", { id: item.id }, result => `Gestoppt. ${people(result.heldBack ?? 0)} bekommen die Mail nicht.`); }}>Stoppen</button>}</span>
    </li>)}</ul>}
  </Card>;
}
