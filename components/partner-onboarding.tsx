"use client";
import { useState } from "react";
import Link from "next/link";
import { partnerOnboardingSchema } from "@/lib/schemas/partner-onboarding";
export function PartnerOnboarding(){
  const [step,setStep]=useState(1),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [data,setData]=useState({gymName:"",companyName:"",contactName:"",phone:"",address:"",city:"",postalCode:"",gymType:"gym",consent:false});
  const field=(key:keyof typeof data,label:string)=><label>{label}<input value={String(data[key])} maxLength={key==="address"?200:key==="phone"?40:key==="postalCode"?12:120} onChange={e=>setData({...data,[key]:e.target.value})}/></label>;
  return <form className="partner-form" onSubmit={async e=>{
    e.preventDefault();setError("");
    if(step<3){setStep(step+1);return;}
    if(!partnerOnboardingSchema.safeParse(data).success){setError("Bitte Angaben und Bestätigung prüfen.");return;}
    setBusy(true);
    try{const r=await fetch("/api/partners/onboarding",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const b=await r.json();if(!r.ok)throw new Error(b.error);window.location.reload();}
    catch(err){setError(err instanceof Error?err.message:"Einreichen fehlgeschlagen.");}finally{setBusy(false);}
  }}>
    <p>Schritt {step} von 3</p><h2>{step===1?"Unternehmen & Kontakt":step===2?"Dein Standort":"Prüfen & einreichen"}</h2>
    <div hidden={step!==1}>{field("companyName","Firma / rechtlicher Betreiber")}{field("gymName","Name des Gyms")}{field("contactName","Ansprechperson")}{field("phone","Telefon")}</div>
    <div hidden={step!==2}>{field("address","Strasse und Hausnummer")}{field("postalCode","Postleitzahl")}{field("city","Ort")}<label>Angebot<select value={data.gymType} onChange={e=>setData({...data,gymType:e.target.value})}><option value="gym">Fitnessstudio</option><option value="studio">Boutique / Kurse</option><option value="functional">Functional Training</option><option value="other">Anderes Angebot</option></select></label><p>Standortland: Schweiz</p></div>
    {step===3&&<><dl>{Object.entries(data).filter(([k])=>k!=="consent").map(([k,v])=><div key={k}><dt>{({gymName:"Gym",companyName:"Firma",contactName:"Kontakt",phone:"Telefon",address:"Adresse",city:"Ort",postalCode:"PLZ",gymType:"Angebot"} as Record<string,string>)[k]}</dt><dd>{String(v)}</dd></div>)}</dl><label className="consent"><input type="checkbox" checked={data.consent} onChange={e=>setData({...data,consent:e.target.checked})}/><span>Ich darf das Unternehmen vertreten und stimme der Bearbeitung dieser Partneranfrage gemäss <Link href="/privacy">Datenschutzhinweis</Link> zu.</span></label><p>Mit der Anfrage entsteht kein Partnervertrag. Gymora stimmt Konditionen, Verifikation und Auszahlungseinrichtung separat mit dir ab. Erst nach Freigabe erscheint dein Gym im Netzwerk.</p></>}
    {error&&<p role="alert">{error}</p>}
    {step>1&&<button type="button" className="button button-outline" disabled={busy} onClick={()=>setStep(step-1)}>Zurück</button>}
    <button type="button" className="button button-lime" hidden={step===3} onClick={()=>{const keys=step===1?["companyName","gymName","contactName","phone"]:["address","postalCode","city"];if(keys.some(k=>String(data[k as keyof typeof data]).trim().length<2)){setError("Bitte alle Angaben ausfüllen.");return;}setError("");setStep(step+1);}}>Weiter</button>
    {step===3&&<button className="button button-lime" disabled={busy}>{busy?"Wird eingereicht …":"Zur Prüfung einreichen"}</button>}
  </form>;
}
