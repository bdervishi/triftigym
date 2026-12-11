"use client";

import { usePathname, useRouter } from "next/navigation";

/** Navigation only: authorization always uses the authenticated server role. */
export function AdminRoleSwitcher() {
  const pathname = usePathname();
  const router = useRouter();
  const area = pathname.startsWith("/admin") ? "admin" : pathname.startsWith("/gym") ? "gym" : "member";
  return (
    <aside aria-label="Admin-Testansicht" style={{ padding: "16px 24px", background: "#15241d", color: "#fff", borderBottom: "2px solid #c5f562", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
      <label htmlFor="admin-view">Admin · Ansicht wechseln</label>
      <select id="admin-view" value={area} onChange={event => router.push(`/${event.target.value}`)} style={{ background: "#fff", color: "#15241d", padding: "10px 14px", borderRadius: 6, fontSize: 16 }}>
        <option value="admin">Administration</option>
        <option value="gym">Gym-Partner</option>
        <option value="member">Mitglied</option>
      </select>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Ansichtswechsel, kein Login als andere Person.</p>
    </aside>
  );
}
