"use client";

import { errorText } from "@/lib/error-text";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, ExternalLink, Mail, Plus, Search, Target, CalendarDays } from "lucide-react";
import { Avatar, Badge, Card, Drawer, EmptyState, KpiGrid, PageHeader, ScrollArea, Skeleton } from "@/components/portal/ui";
import { downloadBlob } from "@/lib/download";
import { formatNumber } from "@/lib/portal/format";
import type { Tone } from "@/lib/portal/status";
import { usePresentation } from "@/components/portal-content";
import { createLeadSchema, type Lead, type LeadFields, leadSources, leadStatuses } from "@/lib/schemas/leads";
import { emptyLead, isFollowUpDue, leadsCsv, localDate, outreachDraft, researchLinks, sourceLabels, statusLabels, type OutreachChannel } from "@/lib/domain/leads";

const examples: Lead[] = [
  { ...emptyLead, id: "demo-1", name: "Beispiel Fitness Zürich", city: "Zürich", source: "google_maps", status: "new", notes: "Fiktives Fitnesscenter für die Vorführung.", created_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T10:00:00Z", last_contacted_at: null },
  { ...emptyLead, id: "demo-2", name: "Beispiel Studio Luzern", city: "Luzern", source: "instagram", status: "replied", next_follow_up: localDate(), notes: "Fiktiver Lead: Kennenlerngespräch vereinbaren.", created_at: "2026-01-01T10:00:00Z", updated_at: "2026-01-01T10:00:00Z", last_contacted_at: "2026-01-01T10:00:00Z" },
];
const leadTone: Record<LeadFields["status"], Tone> = { new: "info", researched: "neutral", contacted: "info", replied: "accent", meeting: "accent", won: "good", lost: "neutral", do_not_contact: "neutral" };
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
  // From the waiting list: ?studio=Name opens that studio, or a new entry with the name filled in.
  const wished = useRef(false);
  useEffect(() => {
    if (demo || loading || error || wished.current) return;
    wished.current = true;
    const params = new URLSearchParams(window.location.search);
    const name = params.get("studio")?.trim().slice(0, 120), votes = Number(params.get("stimmen"));
    if (!name) return;
    window.history.replaceState(null, "", window.location.pathname);
    const known = leads.find(lead => lead.name.toLowerCase() === name.toLowerCase()) ?? null;
    setSelected(known); setEditing(true);
    setForm(known ? fieldsOf(known) : { ...emptyLead, name, city: "Zürich", source: "other", notes: votes > 0 ? `Wunschstudio auf der Warteliste, Stimmen am ${new Date().toLocaleDateString("de-CH")}: ${votes}.` : "Wunschstudio auf der Warteliste." });
    setSubject(known ? `Gymora × ${known.name} – Partnerschaft kennenlernen` : "");
  }, [demo, loading, error, leads]);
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
    } catch (e) { setError(errorText(e, "Speichern fehlgeschlagen.")); } finally { setSaving(false); }
  }
  function generate() {
    setMessage(outreachDraft(form, channel, sender, partnerUrl, followUp)); setSubject(`Gymora × ${form.name} – Partnerschaft kennenlernen`); setCopied(false);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(channel === "email" ? `${subject}\n\n${message}` : message); setCopied(true); }
    catch { setError("Kopieren nicht möglich. Bitte den Text im Feld markieren und kopieren."); }
  }
  function exportCsv() {
    downloadBlob(new Blob([leadsCsv(visible)], { type: "text/csv;charset=utf-8;" }), `gymora-leads-${localDate()}.csv`);
  }
  const due = leads.filter(l => isFollowUpDue(l)).length;
  function close() { if (!dirty || window.confirm("Ungespeicherte Änderungen verwerfen?")) setEditing(false); }
  const editor = <>
    <form className="partner-form lx-form" onSubmit={e=>{e.preventDefault();void save();}}><fieldset disabled={saving} className="lx-fields">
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
      <label className="lx-full">Notizen<textarea rows={5} maxLength={5000} placeholder="Angebot, Ansprechpartner, Gesprächsnotizen …" value={form.notes} onChange={e=>field("notes",e.target.value)}/></label>
      <div className="lx-full lx-actions"><button className="ui-btn ui-btn-primary" type="submit">{saving ? "Speichert …" : "Lead speichern"}</button>{dirty && <span className="ui-muted">Ungespeicherte Änderungen</span>}</div>
    </fieldset></form>
    {error && <div role="alert" className="ui-alert tone-alert"><p>{error}</p></div>}
    {notice && <p role="status" className="ui-note">{notice}</p>}
    {selected?.last_contacted_at && <p className="ui-muted">Zuletzt als kontaktiert markiert: {new Date(selected.last_contacted_at).toLocaleString("de-CH")}</p>}
    {selected && <div className="ui-drawer-section lx-outreach"><h3>Persönlich ansprechen</h3>
      {blocked ? <p className="ui-note">{form.status === "do_not_contact" ? "Kontaktaufnahme gesperrt. Für diesen Lead werden keine Nachrichten vorbereitet." : "Dieser Lead ist abgeschlossen. Für weitere Akquise zuerst den Status prüfen."}</p> : <div className="partner-form">
        <div className="lx-fields"><label>Kanal<select value={channel} onChange={e=>{setChannel(e.target.value as OutreachChannel);setMessage("");}}><option value="email">E-Mail</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="linkedin">LinkedIn</option></select></label><label>Dein Name<input value={sender} maxLength={120} onChange={e=>setSender(e.target.value)}/></label></div>
        <label><input type="checkbox" checked={followUp} onChange={e=>setFollowUp(e.target.checked)}/> Nachfassnachricht</label>
        <div className="lx-actions"><button type="button" className="ui-btn ui-btn-ghost" disabled={dirty || saving} onClick={generate}>Textvorlage einsetzen</button>{dirty && <span className="ui-muted">Zuerst die Kontaktdaten speichern.</span>}</div>
        {message && <>{channel === "email" && <label>Betreff<input value={subject} onChange={e=>setSubject(e.target.value)} maxLength={200}/></label>}<label>Text persönlich anpassen<textarea rows={10} value={message} onChange={e=>{setMessage(e.target.value);setCopied(false);}}/></label>
          <div className="lx-actions"><button type="button" className="ui-btn ui-btn-ghost" disabled={dirty} onClick={copy}>{copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Kopiert" : "Text kopieren"}</button>{channel === "email" && form.email && !demo && !dirty && <a className="ui-btn ui-btn-ghost" href={`mailto:${encodeURIComponent(form.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}><Mail size={15}/> E-Mail-Entwurf öffnen</a>}</div>
          <p>Es wird nichts automatisch versendet. Ein kopierter Text oder geöffneter Entwurf gilt noch nicht als Kontaktaufnahme.</p></>}
        <div className="lx-actions">{selected.source_url && /^https?:\/\//.test(selected.source_url) && <a className="ui-btn ui-btn-ghost" href={selected.source_url} target="_blank" rel="noopener noreferrer">Gespeichertes Profil öffnen <ExternalLink size={14}/></a>}
          <button type="button" className="ui-btn ui-btn-ghost" disabled={dirty || saving} onClick={()=>{if(window.confirm("Hast du dieses Fitnesscenter tatsächlich kontaktiert? Dadurch werden Status und Kontaktzeitpunkt gespeichert."))void save(true);}}><Check size={15}/> Als kontaktiert markieren</button></div>
      </div>}
    </div>}
  </>;
  return <div className="ui-page">
    <PageHeader title="Akquise & Leads" description="Fitnesscenter entdecken, persönlich ansprechen und Gespräche im Blick behalten."
      actions={<button className="ui-btn ui-btn-primary" onClick={() => open(null)} disabled={saving}><Plus size={16}/>Lead erfassen</button>} />
    <KpiGrid items={[
      { label: "Leads", value: formatNumber(total || leads.length), hint: total > leads.length ? `${formatNumber(leads.length)} geladen` : "im CRM", tone: "accent" },
      { label: "Im Gespräch", value: formatNumber(leads.filter(l => ["contacted","replied","meeting"].includes(l.status)).length), hint: "kontaktiert, geantwortet, Termin" },
      { label: "Wiedervorlage fällig", value: formatNumber(due), hint: "heute oder früher", tone: due ? "warn" : "neutral" },
      { label: "Gewonnen", value: formatNumber(leads.filter(l => l.status === "won").length), tone: "good" },
    ]} />
    {error && !editing && <div role="alert" className="ui-alert tone-alert"><p>{error}</p><button type="button" className="ui-btn ui-btn-ghost" onClick={()=>window.location.reload()}>Neu laden</button></div>}
    {notice && !editing && <p role="status" className="ui-note">{notice}</p>}
    <Card flush className="ui-data-card">
      <div className="ui-toolbar">
        <label className="ui-search"><Search size={15}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Fitnesscenter, Ort, Kontakt …" aria-label="Leads suchen"/></label>
        <label className="ui-select"><select value={source} onChange={e=>setSource(e.target.value)} aria-label="Quelle"><option value="">Alle Quellen</option>{leadSources.map(s=><option key={s} value={s}>{sourceLabels[s]}</option>)}</select></label>
        <label className="lx-check"><input type="checkbox" checked={dueOnly} onChange={e=>setDueOnly(e.target.checked)}/> Nur fällige Wiedervorlagen</label>
        <span className="ui-toolbar-spacer"/>
        <button className="ui-btn ui-btn-ghost" onClick={exportCsv} disabled={!visible.length}><Download size={15}/>CSV</button>
      </div>
      <div className="ui-chips" role="group" aria-label="Nach Status filtern">
        <button className={status === "" ? "is-active" : ""} onClick={() => setStatus("")}>Alle <span>{leads.length}</span></button>
        {leadStatuses.filter(s => leads.some(l => l.status === s)).map(s => <button key={s} className={status === s ? "is-active" : ""} onClick={() => setStatus(s)}><i className={`ui-dot tone-${leadTone[s]}`} aria-hidden="true"/>{statusLabels[s]} <span>{leads.filter(l => l.status === s).length}</span></button>)}
      </div>
      {loading && !leads.length ? <Skeleton rows={6}/> : !visible.length ? <EmptyState icon={<Target size={22}/>} title={leads.length ? "Keine passenden Leads" : "Dein erster Partnerkontakt"} action={<button className="ui-btn ui-btn-primary" onClick={()=>open(null)}><Plus size={16}/>Lead erfassen</button>}>{leads.length ? "Passe Suche und Filter an." : "Starte mit einer Region und erfasse ein Fitnesscenter aus deiner Recherche."}</EmptyState> :
      <ScrollArea label="Leads"><table className="ui-table"><thead><tr><th>Fitnesscenter</th><th>Ort</th><th>Quelle</th><th>Status</th><th>Wiedervorlage</th><th>Kontakt</th></tr></thead>
        <tbody>{visible.map(l => <tr key={l.id} onClick={() => open(l)} onKeyDown={e => { if (e.key === "Enter") open(l); }} tabIndex={0} className={selected?.id === l.id && editing ? "is-selected" : ""}>
          <td><span className="ui-cell-person"><Avatar name={l.name}/><b className="ui-strong">{l.name}</b></span></td>
          <td>{l.city}</td><td>{sourceLabels[l.source]}</td>
          <td><Badge tone={leadTone[l.status]}>{statusLabels[l.status]}</Badge></td>
          <td>{l.next_follow_up ? <span className={isFollowUpDue(l) ? "ui-inline-warn" : ""}>{isFollowUpDue(l) ? <CalendarDays size={13}/> : null}{l.next_follow_up.split("-").reverse().join(".")}</span> : "—"}</td>
          <td>{l.phone || l.email || "—"}</td>
        </tr>)}</tbody></table></ScrollArea>}
      <div className="ui-dataview-foot"><span>{visible.length} Treffer in {leads.length} geladenen Leads · CSV exportiert diese Treffer</span>{leads.length<total && <button className="ui-btn ui-btn-ghost" disabled={loading} onClick={()=>setPage(p=>p+1)}>Weitere Leads laden</button>}</div>
    </Card>
    <Card title="Neue Region recherchieren" className="lx-research">
      <p className="ui-muted">Suchergebnisse öffnen, Fitnesscenter prüfen und interessante Kontakte erfassen. Es werden keine Profile automatisch importiert.</p>
      <div className="partner-form lx-fields"><label>Ort oder Region<input value={city} onChange={e=>setCity(e.target.value)} placeholder="Zürich, Luzern, Aargau …" maxLength={120}/></label><label>Angebot<input value={category} onChange={e=>setCategory(e.target.value)} placeholder="Fitnesscenter, Pilates, CrossFit …" maxLength={120}/></label></div>
      <div className="lx-actions">{researchLinks(city,category).map(l=><a key={l.name} href={l.url} target="_blank" rel="noopener noreferrer" className="ui-btn ui-btn-ghost">{l.name}<ExternalLink size={14}/></a>)}</div>
    </Card>
    <Drawer open={editing} onClose={close} wide title={selected?.name || "Lead erfassen"} subtitle={selected ? `${selected.city} · ${statusLabels[selected.status]}` : "Neues Fitnesscenter ins CRM aufnehmen."}>{editing && editor}</Drawer>
  </div>;
}
