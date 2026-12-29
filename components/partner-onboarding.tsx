"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { Alert } from "@/components/auth/auth-fields";
import { errorText } from "@/lib/error-text";
import { OPERATOR } from "@/lib/legal";
import { partnerOnboardingSchema } from "@/lib/schemas/partner-onboarding";

export type PartnerApplication = { id: string; gym_name: string; status: string };
type Data = { gymName: string; companyName: string; contactName: string; phone: string; address: string; city: string; postalCode: string; gymType: string; consent: boolean };
const EMPTY: Data = { gymName: "", companyName: "", contactName: "", phone: "", address: "", city: "", postalCode: "", gymType: "gym", consent: false };
const TYPES: Record<string, string> = { gym: "Fitnessstudio", studio: "Boutique oder Kurse", functional: "Functional Training", other: "Anderes Angebot" };
const LABELS = { gymName: "Name des Studios", companyName: "Firma, die das Studio betreibt", contactName: "Ansprechperson", phone: "Telefon", address: "Strasse und Hausnummer", postalCode: "Postleitzahl", city: "Ort", gymType: "Angebot", consent: "Bestätigung" } satisfies Record<keyof Data, string>;
const STEPS: { title: string; keys: (keyof Data)[] }[] = [
  { title: "Dein Studio", keys: ["gymName", "companyName", "contactName", "phone"] },
  { title: "Dein Standort", keys: ["address", "postalCode", "city", "gymType"] },
  { title: "Prüfen und einreichen", keys: ["consent"] },
];
/** The name typed before signing up. It stays on this device until the application is sent. */
const DRAFT = "gymora.partner.gymName";

/** Letters as large as the wall allows, in percent of its width: limited by the longest word and by the area. */
export function signSize(name: string) {
  const longest = Math.max(...name.split(/[\s-]+/).map(word => word.length), 1);
  return Math.round(Math.max(3, Math.min(12.5, 78 / (0.6 * longest), Math.sqrt(2100 / Math.max(1, name.length)))) * 10) / 10;
}

/** The reception of the sample studio. The name goes on like a neon sign while it is typed. */
export function StudioWall({ name, place }: { name: string; place?: string }) {
  const text = name.trim().slice(0, 60);
  return <aside className="po-wall" aria-hidden="true"><div className="po-scene">
    <Image src="/szenen/empfang.webp" alt="" width={1200} height={1410} sizes="(max-width: 960px) 100vw, 50vw" priority />
    <i className={text ? "po-glow is-on" : "po-glow"} />
    <p className={text ? "po-sign is-on" : "po-sign"}><strong style={{ "--size": signSize(text || "Dein Studio") } as CSSProperties}>{text || "Dein Studio"}</strong>{place?.trim() && <span>{place.trim().slice(0, 40)}</span>}</p>
  </div><small>Vorschau, am Computer erzeugt</small></aside>;
}

function Field({ label, error, ...input }: { label: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="au-field"><div className="au-label"><label htmlFor={id}>{label}</label></div><input id={id} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...input} />{error && <p id={`${id}-error`} className="po-error">{error}</p>}</div>;
}

const useDraft = () => {
  const [name, setName] = useState("");
  useEffect(() => { try { setName(window.localStorage.getItem(DRAFT)?.slice(0, 120) ?? ""); } catch { /* storage switched off */ } }, []);
  return [name, (next: string) => { setName(next); try { if (next) window.localStorage.setItem(DRAFT, next); else window.localStorage.removeItem(DRAFT); } catch { /* the preview still works */ } }] as const;
};

/** Before signing in: the name lights up at once, and waits in the form after the account is created. */
export function PartnerWelcome() {
  const [name, setName] = useDraft();
  return <><div className="po-main"><div className="po-body">
    <h1>So sieht dein Name bei uns aus</h1>
    <p className="au-lead">Bring dein Studio zu Gymora. Du erstellst ein Konto, reichst deinen Standort ein und bekommst nach der Freigabe dein Studio-Portal.</p>
    <div className="au-form"><Field label="Wie heisst dein Studio?" value={name} maxLength={120} autoComplete="organization" placeholder="Name eintippen" onChange={event => setName(event.target.value)} />
      <Link className="au-submit" href="/registrieren?next=%2Fpartners%2Fonboarding">Konto erstellen</Link></div>
    <p className="au-hint po-after">Nimm am besten deine geschäftliche E-Mail-Adresse. Die Anfrage ist unverbindlich.</p>
    <div className="au-other"><p>Schon ein Konto?</p><Link className="au-secondary" href="/login?next=%2Fpartners%2Fonboarding">Anmelden</Link></div>
  </div></div><StudioWall name={name} /></>;
}

/** Where the application stands. */
export function PartnerStatus({ application }: { application: PartnerApplication }) {
  const { status } = application, accepted = status === "accepted", rejected = status === "rejected";
  const reached = accepted ? 3 : status === "reviewing" ? 2 : 1;
  const steps: [string, ReactNode][] = [["Eingereicht", "Deine Angaben sind bei uns."], ["In Prüfung", "Wir schauen uns deinen Standort an und melden uns bei Fragen."], ["Freigegeben", accepted ? "Dein Studio-Portal ist offen." : "Dann öffnet sich dein Studio-Portal."]];
  return <><div className="po-main"><div className="po-body">
    <h1>{accepted ? "Dein Studio ist freigegeben" : rejected ? "Deine Anfrage wurde abgelehnt" : "Deine Anfrage ist bei uns"}</h1>
    <p className="au-lead">{accepted ? <>Willkommen bei Gymora, <b>{application.gym_name}</b>.</> : rejected ? <>Es geht um <b>{application.gym_name}</b>. Wenn du Fragen dazu hast, schreib uns.</> : <>Wir prüfen <b>{application.gym_name}</b>. Du musst nichts weiter tun.</>}</p>
    {!rejected && <ol className="po-track">{steps.map(([title, text], index) => <li key={title} className={index < reached ? "is-done" : ""} aria-current={index === reached - 1 ? "step" : undefined}><i aria-hidden="true">{index < reached && <Check size={18} />}</i><b>{title}</b><span>{text}</span></li>)}</ol>}
    {accepted && <Link className="au-submit po-gap" href="/gym">Studio-Portal öffnen</Link>}
    <p className="au-hint po-after">{accepted ? <Link href="/partners/anleitung">Anleitung für die ersten Schritte</Link> : <>{OPERATOR.email && <>Etwas ergänzen? Schreib an <a href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a>. </>}Deine Referenz: <span className="po-ref">{application.id}</span></>}</p>
  </div></div><StudioWall name={rejected ? "" : application.gym_name} /></>;
}

export function PartnerOnboarding() {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wrong, setWrong] = useState<Partial<Record<keyof Data, string>>>({});
  const [draft, setDraft] = useDraft();
  const [rest, setRest] = useState<Data>(EMPTY);
  const data: Data = { ...rest, gymName: draft };
  const title = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const change = (key: keyof Data, value: string | boolean) => { if (key === "gymName") setDraft(String(value)); else setRest({ ...rest, [key]: value }); if (wrong[key]) setWrong({ ...wrong, [key]: undefined }); };
  const go = (next: number) => { setStep(next); setError(""); setWrong({}); window.setTimeout(() => title.current?.focus(), 0); };
  /** Marks what is missing in the given steps and returns the first step with a problem. */
  function check(steps: number[]) {
    const result = partnerOnboardingSchema.safeParse(data), found: typeof wrong = {};
    if (!result.success) for (const issue of result.error.issues) { const key = issue.path[0] as keyof Data; if (steps.some(index => STEPS[index].keys.includes(key))) found[key] = key === "consent" ? "Ohne diese Bestätigung können wir deine Anfrage nicht prüfen." : data[key] ? "Bitte prüfe diese Angabe." : "Diese Angabe fehlt noch."; }
    setWrong(found);
    if (Object.keys(found).length) window.setTimeout(() => form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus(), 0);
    return steps.find(index => STEPS[index].keys.some(key => found[key])) ?? -1;
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (step < 2) { if (check([step]) < 0) go(step + 1); return; }
    const problem = check([0, 1, 2]);
    if (problem >= 0) { setStep(problem); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/partners/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setDraft(""); window.location.reload();
    } catch (failure) { setError(errorText(failure, "Deine Anfrage konnte nicht eingereicht werden. Bitte versuche es noch einmal.")); setBusy(false); }
  }
  const field = (key: Exclude<keyof Data, "consent" | "gymType">, more: InputHTMLAttributes<HTMLInputElement>) => <Field label={LABELS[key]} value={data[key]} error={wrong[key]} onChange={event => change(key, event.target.value)} maxLength={120} {...more} />;
  const place = `${data.postalCode} ${data.city}`;
  return <><div className="po-main"><form className="po-body" ref={form} onSubmit={submit} noValidate>
    <div className="po-steps"><span>Schritt {step + 1} von 3</span><div aria-hidden="true">{STEPS.map((item, index) => <i key={item.title} className={index <= step ? "is-on" : ""} />)}</div></div>
    <h1 ref={title} tabIndex={-1}>{STEPS[step].title}</h1>
    {step === 0 && <div className="au-form">{field("gymName", { autoComplete: "organization", placeholder: "Leuchtet gleich an der Wand" })}{field("companyName", { placeholder: "Zum Beispiel: Muster Fitness GmbH" })}{field("contactName", { autoComplete: "name" })}{field("phone", { type: "tel", autoComplete: "tel", maxLength: 40 })}</div>}
    {step === 1 && <div className="au-form">{field("address", { autoComplete: "street-address", maxLength: 200 })}<div className="po-pair">{field("postalCode", { inputMode: "numeric", autoComplete: "postal-code", maxLength: 12 })}{field("city", { autoComplete: "address-level2" })}</div>
      <fieldset className="po-types"><legend>Was bietet ihr an?</legend>{Object.entries(TYPES).map(([value, label]) => <label key={value}><input type="radio" name="gymType" checked={data.gymType === value} onChange={() => change("gymType", value)} /><span>{label}</span></label>)}</fieldset>
      <p className="au-hint">Im Moment nehmen wir Studios in der Schweiz auf.</p></div>}
    {step === 2 && <><div className="po-review">{[0, 1].map(index => <section key={index}><header><h2>{STEPS[index].title}</h2><button type="button" className="au-link" onClick={() => go(index)}>Ändern</button></header><dl>{STEPS[index].keys.map(key => <div key={key}><dt>{LABELS[key]}</dt><dd>{key === "gymType" ? TYPES[data.gymType] : String(data[key])}</dd></div>)}</dl></section>)}</div>
      <label className="po-consent"><input type="checkbox" checked={data.consent} aria-invalid={wrong.consent ? true : undefined} aria-describedby={wrong.consent ? "po-consent-error" : undefined} onChange={event => change("consent", event.target.checked)} /><span>Ich darf das Unternehmen vertreten und stimme der Bearbeitung dieser Partneranfrage gemäss <Link href="/privacy">Datenschutzhinweis</Link> zu.</span></label>
      {wrong.consent && <p id="po-consent-error" className="po-error">{wrong.consent}</p>}
      <p className="au-hint po-after">Mit der Anfrage entsteht noch kein Vertrag. Konditionen und Auszahlung klären wir danach mit dir. Dein Studio erscheint erst nach der Freigabe.</p></>}
    {error && <div className="po-gap"><Alert>{error}</Alert></div>}
    <div className="po-buttons">{step > 0 && <button type="button" className="au-secondary" disabled={busy} onClick={() => go(step - 1)}>Zurück</button>}<button className="au-submit" disabled={busy}>{busy ? "Wird eingereicht …" : step === 2 ? "Anfrage einreichen" : "Weiter"}</button></div>
  </form></div><StudioWall name={data.gymName} place={step > 0 ? place : ""} /></>;
}
