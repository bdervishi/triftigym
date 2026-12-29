"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AdminRoleSwitcher } from "@/components/admin-role-switcher";
import { LiveArea } from "@/components/live-area";
import { PresentationContext } from "@/components/presentation-context";

export { usePresentation } from "@/components/presentation-context";

/** Pages that load their own live data and must render instead of the generic table view. */
export function rendersOwnLiveData(pathname: string) {
  return ["/admin/pitches", "/admin/leads", "/admin/warteliste", "/gym/qr"].includes(pathname) || /^\/(admin|gym|member)\/live-floor\/?$/.test(pathname) || /^\/member\/gyms\/[^/]+\/?$/.test(pathname) || /^\/(admin|gym)\/(usage|zones|display|rundgang)\/?$/.test(pathname) || /^\/(gym\/kameras|admin\/kamera-auftraege|installateur)\/?$/.test(pathname);
}

export function PortalContent({ area, isAdmin, children }: { area: "admin" | "gym" | "member" | "installer"; isAdmin: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  // Live data is the default; admins switch to the presentation with sample data on purpose.
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    try { setDemo(isAdmin && sessionStorage.getItem("trifti-presentation") === "demo"); } catch { /* Safe default: live data. */ }
  }, [isAdmin]);
  function switchMode() {
    const next = !demo;
    setDemo(next);
    try { sessionStorage.setItem("trifti-presentation", next ? "demo" : "live"); } catch { /* Preference is optional. */ }
  }
  const presenting = isAdmin && demo;
  useEffect(() => { document.body.classList.toggle("ui-presenting", presenting); return () => document.body.classList.remove("ui-presenting"); }, [presenting]);
  return <PresentationContext.Provider value={presenting}>
    {isAdmin && <AdminRoleSwitcher presenting={presenting} onToggle={switchMode} />}
    {presenting && <div className="ui-demo-ribbon" role="note">Vorführung · Beispieldaten</div>}
    {rendersOwnLiveData(pathname) ? children : <LiveArea area={area === "installer" ? "member" : area} />}
  </PresentationContext.Provider>;
}
