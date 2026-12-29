"use client";

import { usePathname, useRouter } from "next/navigation";
import { Building2, Eye, HardHat, Shield, UserRound } from "lucide-react";

/** Navigation only: authorization always uses the authenticated server role. */
export function AdminRoleSwitcher({ presenting, onToggle }: { presenting?: boolean; onToggle?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const area = pathname.startsWith("/admin") ? "admin" : pathname.startsWith("/gym") ? "gym" : pathname.startsWith("/installateur") ? "installateur" : "member";
  const views = [
    { value: "admin", label: "Verwaltung", icon: <Shield size={14} /> },
    { value: "gym", label: "Gym-Partner", icon: <Building2 size={14} /> },
    { value: "member", label: "Mitglied", icon: <UserRound size={14} /> },
    { value: "installateur", label: "Installateur", icon: <HardHat size={14} /> },
  ];
  return <aside className="ui-adminbar" aria-label="Admin-Werkzeuge">
    <div className="ui-adminbar-group"><span className="ui-adminbar-label">Ansicht</span>
      <div className="ui-segmented is-dark" role="radiogroup" aria-label="Ansicht wechseln">{views.map(view => <button key={view.value} type="button" role="radio" aria-checked={area === view.value} className={area === view.value ? "is-active" : ""} aria-label={view.label} onClick={() => router.push(`/${view.value}`)}>{view.icon}<span>{view.label}</span></button>)}</div>
    </div>
    {onToggle && <div className="ui-adminbar-group"><span className="ui-adminbar-label">Daten</span>
      <div className="ui-segmented is-dark" role="radiogroup" aria-label="Datenquelle">
        <button type="button" role="radio" aria-checked={!presenting} className={!presenting ? "is-active" : ""} aria-label="Live" onClick={() => presenting && onToggle()}><i className="ui-live-dot" aria-hidden="true" /><span>Live</span></button>
        <button type="button" role="radio" aria-checked={Boolean(presenting)} className={presenting ? "is-active" : ""} aria-label="Vorführung" onClick={() => !presenting && onToggle()}><Eye size={14} /><span>Vorführung</span></button>
      </div>
    </div>}
    <p className="ui-adminbar-note">{presenting ? "Vorführung mit fiktiven Beispieldaten. Keine Datenbankänderungen, keine Zahlungen." : "Echte Daten. Ansichtswechsel ist kein Login als andere Person."}</p>
  </aside>;
}
