"use client";

import Link from "next/link";
import { Cctv } from "lucide-react";
import { usePresentation } from "@/components/portal-content";
import { useCameraData } from "@/components/portal/use-camera-data";

/** On the leads page: new camera package requests from partner studios, with a link to the pipeline. */
export function CameraRequestsNotice() {
  const presenting = usePresentation();
  const { data } = useCameraData(presenting);
  const fresh = data?.orders.filter(order => order.status === "requested") ?? [];
  if (!fresh.length) return null;
  const names = fresh.slice(0, 3).map(order => order.gym?.name ?? "Studio").join(", ");
  return <aside className="ui-insight tone-warn cp-leads-notice">
    <span className="ui-insight-icon"><Cctv size={18} /></span>
    <div><b>{fresh.length === 1 ? "1 neue Anfrage für das Kamera-Paket" : `${fresh.length} neue Anfragen für das Kamera-Paket`}</b>
      <p>{names}{fresh.length > 3 ? " und weitere" : ""}. <Link href="/admin/kamera-auftraege">Zu den Kamera-Aufträgen</Link></p></div>
  </aside>;
}
