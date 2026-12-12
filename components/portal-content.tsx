"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AdminRoleSwitcher } from "@/components/admin-role-switcher";
import { LiveArea } from "@/components/live-area";

const PresentationContext = createContext(false);
export function usePresentation() { return useContext(PresentationContext); }

/** Pages that load their own live data and must render instead of the generic table view. */
export function rendersOwnLiveData(pathname: string) {
  return ["/admin/pitches", "/admin/leads", "/gym/qr"].includes(pathname) || /^\/(admin|gym|member)\/live-floor\/?$/.test(pathname);
}

export function PortalContent({ area, isAdmin, children }: { area: "admin" | "gym" | "member"; isAdmin: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const [demo, setDemo] = useState(isAdmin);
  useEffect(() => {
    try { setDemo(isAdmin && sessionStorage.getItem("trifti-presentation") !== "live"); } catch { /* Safe default: admin-only presentation. */ }
  }, [isAdmin]);
  function switchMode() {
    const next = !demo;
    setDemo(next);
    try { sessionStorage.setItem("trifti-presentation", next ? "demo" : "live"); } catch { /* Preference is optional. */ }
  }
  const presenting = isAdmin && demo;
  return <PresentationContext.Provider value={presenting}>
    {isAdmin && <><AdminRoleSwitcher /><div className="presentation-toolbar">
      <div><strong>{presenting ? "VORFÜHRUNG · Beispieldaten" : "LIVE · Supabase-Daten"}</strong>
        <p>{presenting ? "Fiktive Konten und Beträge. Keine Datenbankänderungen, keine Zahlungen. Nur für Administratoren sichtbar." : "Echte Kontodaten. Deine Adminrechte bleiben auch in der Gym- und Mitgliederansicht aktiv."}</p></div>
      <button className="button button-outline" onClick={switchMode}>{presenting ? "Live-Daten öffnen" : "Vorführung öffnen"}</button>
    </div></>}
    {presenting || rendersOwnLiveData(pathname) ? children : <LiveArea area={area} />}
  </PresentationContext.Provider>;
}
