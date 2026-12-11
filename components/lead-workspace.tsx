"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, ExternalLink, Mail, Plus, Search, Target, CalendarDays } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { createLeadSchema, type Lead, type LeadFields, leadSources, leadStatuses } from "@/lib/schemas/leads";
import { emptyLead, isFollowUpDue, leadsCsv, localDate, outreachDraft, researchLinks, sourceLabels, statusLabels, type OutreachChannel } from "@/lib/domain/leads";

const examples: Lead[] = [
  { ...emptyLead, id: "demo-1", name: "Beispiel Fitness Zürich", city: "Zürich", source: "google_maps", status: "new", notes: "Fiktives Fitnesscenter für die Vorführung.", created_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T10:00:00Z", last_contacted_at: null },
  { ...emptyLead, id: "demo-2", name: "Beispiel Studio Luzern", city: "Luzern", source: "instagram", status: "replied", next_follow_up: localDate(), notes: "Fiktiver Lead: Kennenlerngespräch vereinbaren.", created_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T10:00:00Z", last_contacted_at: "2026-01-01T10:00:00Z" },
];
const fieldsOf = (lead: Lead): LeadFields => Object.fromEntries(Object.keys(emptyLead).map(key => [key, lead[key as keyof LeadFields]])) as LeadFields;

export function LeadWorkspace() {
  const demo = usePresentation();
  // Remount on mode change: demo entries and drafts never leak into live data.
  return <Workspace key={demo ? "demo" : "live"} demo={demo} />;
}
function Workspace({ demo }: { demo: boolean }) {
  const [leads, setLeads] = useState<Lead[]>(demo ? examples : []);
  const [total, setTotal] = useState(demo ? examples.length : 0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);
  const [form, setForm] = useState<LeadFields>({ ...emptyLead });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [city, setCity] = useState("Zürich");
  const [category, setCategory] = useState("Fitnesscenter");
  const [channel, setChannel] = useState<OutreachChannel>("email");
  const [sender, setSender] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [message, setMessage] = useState("");
  const [subject, setSubject] = useState("");
  const [copied, setCopied] = useState(false);
  const [partnerUrl, setPartnerUrl] = useState("");
  const dirty = editing && JSON.stringify(form) !== JSON.stringify(selected ? fieldsOf(selected) : emptyLead);
  const blocked = ["do_not_contact", "lost", "won"].includes(form.status);
  const visible = useMemo(() => leads.filter(l => (!source || l.source === source) && (!status || l.status === status) && (!dueOnly || isFollowUpDue(l)) && `${l.name} ${l.city} ${l.contact_name} ${l.email}`.toLowerCase().includes(query.toLowerCase())), [leads,source,status,dueOnly,query]);
  useEffect(() => { setPartnerUrl(`${window.location.origin}/partners`); }, []);
  useEffect(() => {
    if (demo) return;
    const controller = new AbortController();
    setLoading(true); setError("");
    fetch(`/api/admin/leads?page=${page}`, { signal: controller.signal, cache: "no-store" }).then(async r => {
      const body = await r.json(); if (!r.ok) throw new Error(body.error || "Laden fehlgeschlagen.");
      setLeads(old => page === 0 ? body.leads : [...old, ...body.leads.filter((l: Lead) => !old.some(o => o.id === l.id))]); setTotal(body.total);
    }).catch(e => { if (e.name !== "AbortError") setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [demo,page]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload",warn); return () => window.removeEventListener("beforeunload",warn);
  }, [dirty]);
  function open(lead: Lead | null) {
    if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen?")) return;
    setSelected(lead); setForm(lead ? fieldsOf(lead) : { ...emptyLead, city }); setEditing(true); setNotice(""); setError(""); setMessage(""); setCopied(false); setFollowUp(false);
    setSubject(lead ? `Gymora × ${lead.name} – Partnerschaft kennenlernen` : "");
  }
  function field<K extends keyof LeadFields>(key: K, value: LeadFields[K]) { setForm(old => ({ ...old, [key]: value })); }
  async function save(markContacted = false) {
    if (saving) return;
    if (markContacted && (!selected || dirty || blocked)) return;
    const values = markContacted ? { ...form, status: "contacted" as const } : form;
    const parsed = createLeadSchema.safeParse(values);
    if (!parsed.success) { setError("Bitte Name, Ort, E-Mail, vollständige Links und Wiedervorlage prüfen."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      let saved: Lead;
      if (demo) {
        if (leads.some(l => l.id !== selected?.id && l.name.toLowerCase() === values.name.trim().toLowerCase() && l.city.toLowerCase() === values.city.trim().toLowerCase())) throw new Error("Dieses Fitnesscenter ist bereits erfasst.");
        const now = new Date().toISOString();
        saved = { ...parsed.data, id: selected?.id || crypto.randomUUID(), created_at: selected?.created_at || now, updated_at: now, last_contacted_at: markContacted ? now : selected?.last_contacted_at || null };
      } else {
        const r = await fetch("/api/admin/leads", { method: selected ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...parsed.data, ...(selected ? { id: selected.id, expected_updated_at: selected.updated_at, mark_contacted: markContacted } : {}) }) });
        const body = await r.json(); if (!r.ok) throw new Error(body.error || "Speichern fehlgeschlagen."); saved = body.lead;
      }
      setLeads(old => selected ? old.map(l => l.id === saved.id ? saved : l) : [saved, ...old]);
      if (!selected) setTotal(v => v + 1);
      setSelected(saved); setForm(fieldsOf(saved)); setMessage(""); setCopied(false);
      setNotice(demo ? "In der Vorführung gespeichert – nur bis zum Neuladen." : markContacted ? "Kontaktaufnahme protokolliert." : "Lead gespeichert.");
    } catch (e) { setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen."); } finally { setSaving(false); }
  }
  function generate() {
    setMessage(outreachDraft(form, channel, sender, partnerUrl, followUp)); setSubject(`Gymora × ${form.name} – Partnerschaft kennenlernen`); setCopied(false);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(channel === "email" ? `${subject}\n\n${message}` : message); setCopied(true); }
    catch { setError("Kopieren nicht möglich. Bitte den Text im Feld markieren und kopieren."); }
  }
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([leadsCsv(visible)], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a"); a.href = url; a.download = `gymora-leads-${localDate()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <div className="portal-content acquisition">
    <section className="acq-heading"><div><p className="eyebrow">GYMORA / WACHSTUM</p><h2>Aus Kontakten werden Partner.</h2><p>Fitnesscenter entdecken, persönlich ansprechen und Gespräche im Blick behalten.</p></div><button className="button button-lime" onClick={() => open(null)} disabled={saving}><Plus size={17}/> Lead erfassen</button></section>
    <section className="acq-metrics" aria-label="Akquise-Übersicht">
      <article><Target size={18}/><b>{leads.length}</b><span>Geladene Leads{total > leads.length ? ` von ${total}` : ""}</span></article>
      <article><Mail size={18}/><b>{leads.filter(l => ["contacted","replied","meeting"].includes(l.status)).length}</b><span>Im Gesprächsprozess</span></article>
      <article><CalendarDays size={18}/><b>{leads.filter(l => isFollowUpDue(l)).length}</b><span>Wiedervorlage fällig</span></article>
      <article><Check size={18}/><b>{leads.filter(l => l.status === "won").length}</b><span>Gewonnen</span></article>
    </section>
    <section className="portal-card acq-research"><div><p className="eyebrow">01 / ENTDECKEN</p><h3>Deine nächste Partnerregion</h3><p>Suchergebnisse öffnen, Fitnesscenter prüfen und interessante Kontakte erfassen.</p></div><div className="acq-research-inputs"><label>Ort oder Region<input value={city} onChange={e=>setCity(e.target.value)} placeholder="Zürich, Luzern, Aargau …" maxLength={120}/></label><label>Angebot<input value={category} onChange={e=>setCategory(e.target.value)} placeholder="Fitnesscenter, Pilates, CrossFit …" maxLength={120}/></label></div><div className="acq-links">{researchLinks(city,category).map(l=><a key={l.name} href={l.url} target="_blank" rel="noopener noreferrer" className="button button-outline">{l.name}<ExternalLink size={14}/></a>)}</div><small>Recherche öffnet externe Suchergebnisse. Es werden keine Profile automatisch importiert.</small></section>
    {error && <div role="alert" className="form-message error">{error}<button type="button" className="button button-outline" onClick={()=>window.location.reload()}>Neu laden</button></div>}
    {notice && <p role="status" className="acq-notice">{notice}</p>}
    <div className={`acq-workspace ${editing ? "has-editor" : ""}`}>
      <section className="portal-card acq-list"><div className="acq-list-title"><div><p className="eyebrow">02 / BEARBEITEN</p><h3>Deine Lead-Liste</h3></div><button className="button button-outline button-sm" onClick={exportCsv} disabled={!visible.length}><Download size={15}/> CSV</button></div>
        <div className="acq-filters"><label className="acq-search"><span><Search size={14}/> Suchen</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Fitnesscenter, Ort, Kontakt …"/></label><label>Quelle<select value={source} onChange={e=>setSource(e.target.value)}><option value="">Alle Quellen</option>{leadSources.map(s=><option key={s} value={s}>{sourceLabels[s]}</option>)}</select></label><label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Alle Status</option>{leadStatuses.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label></div>
        <label className="acq-checkbox"><input type="checkbox" checked={dueOnly} onChange={e=>setDueOnly(e.target.checked)}/> Nur fällige Wiedervorlagen</label>
        <p className="acq-count">{visible.length} Treffer in {leads.length} geladenen Leads · CSV exportiert diese Treffer</p>
        {loading && <p role="status">Leads werden geladen …</p>}
        {!visible.length && !loading && <div className="acq-empty"><Target size={28}/><h3>{leads.length ? "Keine passenden Leads" : "Dein erster Partnerkontakt"}</h3><p>{leads.length ? "Passe Suche und Filter an." : "Starte mit einer Region und erfasse ein Fitnesscenter aus deiner Recherche."}</p><button className="button button-lime" onClick={()=>open(null)}>Lead erfassen</button></div>}
        <div className="acq-rows">{visible.map(l=><button key={l.id} className={`acq-row ${selected?.id===l.id ? "selected" : ""}`} onClick={()=>open(l)} disabled={saving}><span className="acq-avatar">{l.name.slice(0,2).toUpperCase()}</span><span className="acq-row-name"><strong>{l.name}</strong><small>{l.city} · {sourceLabels[l.source]}</small></span><span className="acq-row-status"><span className={`acq-badge stage-${l.status}`}>{statusLabels[l.status]}</span>{l.next_follow_up && <small className={isFollowUpDue(l) ? "acq-due" : ""}>{isFollowUpDue(l) ? "Fällig: " : "Wiedervorlage: "}{l.next_follow_up.split("-").reverse().join(".")}</small>}</span></button>)}</div>
        {leads.length<total && <button className="button button-outline" disabled={loading} onClick={()=>setPage(p=>p+1)}>Weitere Leads laden</button>}
      </section>
      {editing && <section className="portal-card acq-editor"><div className="acq-list-title"><div><p className="eyebrow">{selected ? "KONTAKTDETAILS" : "NEUER LEAD"}</p><h3>{selected?.name || "Fitnesscenter erfassen"}</h3></div><button className="button button-outline button-sm" disabled={saving} onClick={()=>{if(!dirty || window.confirm("Ungespeicherte Änderungen verwerfen?"))setEditing(false);}}>Schliessen</button></div>
        <form onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={saving} className="acq-fields">
          <label>Fitnesscenter *<input required minLength={2} maxLength={120} value={form.name} onChange={e=>field("name",e.target.value)}/></label>
          <label>Ort *<input required minLength={2} maxLength={120} value={form.city} onChange={e=>field("city",e.target.value)}/></label>
          <label>Kontaktperson<input maxLength={120} value={form.contact_name} onChange={e=>field("contact_name",e.target.value)}/></label>
          <label>E-Mail<input type="email" maxLength={254} value={form.email} onChange={e=>field("email",e.target.value)}/></label>
          <label>Telefon<input type="tel" maxLength={50} value={form.phone} onChange={e=>field("phone",e.target.value)}/></label>
          <label>Website<input type="url" placeholder="https://…" maxLength={1000} value={form.website} onChange={e=>field("website",e.target.value)}/></label>
          <label>Quelle<select value={form.source} onChange={e=>field("source",e.target.value as LeadFields["source"])}>{leadSources.map(s=><option key={s} value={s}>{sourceLabels[s]}</option>)}</select></label>
          <label>Profil- oder Quellenlink<input type="url" placeholder="https://…" maxLength={1000} value={form.source_url} onChange={e=>field("source_url",e.target.value)}/></label>
          <label>Status<select value={form.status} onChange={e=>field("status",e.target.value as LeadFields["status"])}>{leadStatuses.map(s=><option key={s} value={s}>{statusLabels[s]}</option>)}</select></label>
          <label>Wiedervorlage<input type="date" value={form.next_follow_up} onChange={e=>field("next_follow_up",e.target.value)}/></label>
          <label className="acq-full">Notizen<textarea rows={3} maxLength={5000} placeholder="Angebot, Ansprechpartner, Gesprächsnotizen …" value={form.notes} onChange={e=>field("notes",e.target.value)}/></label>
          <div className="acq-full acq-actions"><button className="button button-lime" type="submit">{saving ? "Speichert …" : "Lead speichern"}</button>{dirty && <small>Ungespeicherte Änderungen</small>}</div>
        </fieldset></form>
        {selected?.last_contacted_at && <p className="acq-count">Zuletzt als kontaktiert markiert: {new Date(selected.last_contacted_at).toLocaleString("de-CH")}</p>}
        <section className="acq-outreach"><p className="eyebrow">03 / PERSÖNLICH ANSPRECHEN</p><h3>Dein Nachrichtenentwurf</h3>
          {blocked ? <p className="acq-notice">{form.status === "do_not_contact" ? "Kontaktaufnahme gesperrt. Für diesen Lead werden keine Nachrichten vorbereitet." : "Dieser Lead ist abgeschlossen. Für weitere Akquise zuerst den Status prüfen."}</p> : <>
            <div className="acq-fields"><label>Kanal<select value={channel} onChange={e=>{setChannel(e.target.value as OutreachChannel);setMessage("");}}><option value="email">E-Mail</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="linkedin">LinkedIn</option></select></label><label>Dein Name<input value={sender} maxLength={120} onChange={e=>setSender(e.target.value)}/></label></div>
            <label className="acq-checkbox"><input type="checkbox" checked={followUp} onChange={e=>setFollowUp(e.target.checked)}/> Nachfassnachricht</label>
            <button className="button button-outline" disabled={!selected || dirty || saving} onClick={generate}>Textvorlage einsetzen</button>
            {(!selected || dirty) && <p className="acq-count">Speichere zuerst die Kontaktdaten, um den passenden Entwurf zu erstellen.</p>}
            {message && <><label className="acq-draft">{channel === "email" ? "Betreff" : ""}{channel === "email" && <input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={200}/>}</label><label className="acq-draft">Text persönlich anpassen<textarea rows={10} value={message} onChange={e=>{setMessage(e.target.value);setCopied(false);}}/></label><div className="acq-actions"><button className="button button-outline" disabled={dirty} onClick={copy}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Kopiert" : "Text kopieren"}</button>{channel === "email" && form.email && !demo && !dirty && <a className="button button-outline" href={`mailto:${encodeURIComponent(form.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}><Mail size={15}/> E-Mail-Entwurf öffnen</a>}</div><p className="acq-count">Es wird nichts automatisch versendet. Ein kopierter Text oder geöffneter Entwurf gilt noch nicht als Kontaktaufnahme.</p></>}
            {selected?.source_url && /^https?:\/\//.test(selected.source_url) && <a className="acq-profile" href={selected.source_url} target="_blank" rel="noopener noreferrer">Gespeichertes Profil öffnen <ExternalLink size={14}/></a>}
            {selected && <button className="button button-outline" disabled={dirty || saving} onClick={()=>{if(window.confirm("Hast du dieses Fitnesscenter tatsächlich kontaktiert? Dadurch werden Status und Kontaktzeitpunkt gespeichert."))void save(true);}}>Als kontaktiert markieren</button>}
          </>}
        </section>
      </section>}
    </div>
  </div>;
}
