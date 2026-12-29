"use client";

import { Activity, Rotate3d, Cctv, HardHat, BarChart3, MonitorPlay, SquareDashedMousePointer, Building2, Camera, ChevronRight, ClipboardCheck, CreditCard, Flag, LayoutDashboard, ListChecks, Menu, QrCode, ReceiptText, ScrollText, ShieldAlert, Store, Target, TrendingUp, Users, UsersRound, WalletCards, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Brand } from "@/components/brand";
import { AccountActions } from "@/components/account-actions";
import { isDemoMode } from "@/lib/demo/mode";

type NavItem = { label: string; href: string; icon: LucideIcon };
type NavGroup = { label: string; items: NavItem[] };

const adminNav: NavGroup[] = [
  { label: "Überblick", items: [{ label: "Übersicht", href: "/admin", icon: LayoutDashboard }, { label: "Analytics", href: "/admin/analytics", icon: BarChart3 }, { label: "Live Floor", href: "/admin/live-floor", icon: Camera }, { label: "Geräte-Auslastung", href: "/admin/usage", icon: Activity }, { label: "Zonen & Kameras", href: "/admin/zones", icon: SquareDashedMousePointer }, { label: "Eingangs-Display", href: "/admin/display", icon: MonitorPlay }] },
  { label: "Partner & Mitglieder", items: [{ label: "Bewerbungen", href: "/admin/applications", icon: ClipboardCheck }, { label: "Gyms", href: "/admin/gyms", icon: Building2 }, { label: "360°-Rundgänge", href: "/admin/rundgang", icon: Rotate3d }, { label: "Konten", href: "/admin/members", icon: Users }, { label: "Tarife", href: "/admin/memberships", icon: CreditCard }] },
  { label: "Finanzen", items: [{ label: "Rewards", href: "/admin/rewards", icon: WalletCards }, { label: "Zahlungen", href: "/admin/payments", icon: ReceiptText }, { label: "Auszahlungen", href: "/admin/payouts", icon: TrendingUp }] },
  { label: "Wachstum", items: [{ label: "Warteliste", href: "/admin/warteliste", icon: ListChecks }, { label: "Akquise & Leads", href: "/admin/leads", icon: Target }, { label: "Kamera-Aufträge", href: "/admin/kamera-auftraege", icon: Cctv }, { label: "Pitches", href: "/admin/pitches", icon: Flag }] },
  { label: "Sicherheit", items: [{ label: "Prüffälle", href: "/admin/fraud", icon: ShieldAlert }, { label: "Systemprotokoll", href: "/admin/settings", icon: ScrollText }] },
];
const gymNav: NavGroup[] = [
  { label: "Studio", items: [{ label: "Übersicht", href: "/gym", icon: LayoutDashboard }, { label: "QR-Check-in", href: "/gym/qr", icon: QrCode }, { label: "Live Floor", href: "/gym/live-floor", icon: Camera }, { label: "Auslastung", href: "/gym/usage", icon: Activity }, { label: "Zonen & Kameras", href: "/gym/zones", icon: SquareDashedMousePointer }, { label: "Eingangs-Display", href: "/gym/display", icon: MonitorPlay }, { label: "Kamera-Paket", href: "/gym/kameras", icon: Cctv }] },
  { label: "Mitglieder", items: [{ label: "Check-ins", href: "/gym/checkins", icon: ClipboardCheck }, { label: "Mitglieder", href: "/gym/members", icon: UsersRound }] },
  { label: "Finanzen", items: [{ label: "Auszahlungen", href: "/gym/payouts", icon: WalletCards }] },
  { label: "Einstellungen", items: [{ label: "Gym-Profil", href: "/gym/profile", icon: Store }, { label: "360°-Rundgang", href: "/gym/rundgang", icon: Rotate3d }, { label: "Team", href: "/gym/settings", icon: Users }] },
];

const installerNav: NavGroup[] = [
  { label: "Montage", items: [{ label: "Meine Aufträge", href: "/installateur", icon: HardHat }] },
];

type PortalKind = "gym" | "admin" | "installer";
const KIND_HOME: Record<PortalKind, string> = { gym: "/gym", admin: "/admin", installer: "/installateur" };
const KIND_TAG: Record<PortalKind, string> = { gym: "Partner", admin: "Admin", installer: "Installateur" };
const KIND_AREA: Record<PortalKind, string> = { gym: "Partnerportal", admin: "Verwaltung", installer: "Installateur" };

export function portalNav(kind: PortalKind) { return kind === "gym" ? gymNav : kind === "admin" ? adminNav : installerNav; }

function isActive(href: string, pathname: string, kind: PortalKind) {
  return href === KIND_HOME[kind] ? pathname === href || pathname === `${href}/` : pathname === href || pathname.startsWith(`${href}/`);
}

export function PortalShell({ kind, children }: { kind: PortalKind; children: React.ReactNode }) {
  const pathname = usePathname();
  const groups = portalNav(kind);
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [pathname]);
  const current = groups.flatMap(group => group.items.map(item => ({ ...item, group: group.label }))).find(item => isActive(item.href, pathname, kind));
  return <div className={`ui-shell ${open ? "is-nav-open" : ""}`}>
    <aside className="ui-side" aria-label={KIND_AREA[kind]}>
      <div className="ui-side-brand"><Brand href={KIND_HOME[kind]} /><span className="ui-side-tag">{KIND_TAG[kind]}</span>
        <button className="ui-icon-button ui-side-close" onClick={() => setOpen(false)} aria-label="Menü schliessen"><X size={18} /></button></div>
      <nav className="ui-side-nav">
        {groups.map(group => <div key={group.label} className="ui-side-group"><p>{group.label}</p>
          {group.items.map(item => { const Icon = item.icon; const active = isActive(item.href, pathname, kind); return <Link key={item.href} href={item.href} className={active ? "is-active" : ""} aria-current={active ? "page" : undefined}><Icon size={17} /><span>{item.label}</span></Link>; })}
        </div>)}
      </nav>
      <div className="ui-side-foot">
        <span className={`ui-env ${isDemoMode ? "is-demo" : ""}`}><i /><span className="ui-env-live">{isDemoMode ? "Demo-Modus" : "Live verbunden"}</span><span className="ui-env-presenting">Vorführung</span></span>
        <div className="ui-side-links"><Link href="/">Website</Link><AccountActions /></div>
        <small>Gymora · Trifti GmbH</small>
      </div>
    </aside>
    <button className="ui-scrim" aria-label="Menü schliessen" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1} />
    <div className="ui-main">
      <header className="ui-topbar">
        <button className="ui-icon-button ui-menu-button" onClick={() => setOpen(true)} aria-label="Menü öffnen"><Menu size={20} /></button>
        <nav className="ui-crumbs" aria-label="Pfad"><span>{KIND_AREA[kind]}</span>{current && <><ChevronRight size={14} aria-hidden="true" /><span>{current.group}</span><ChevronRight size={14} aria-hidden="true" /><b>{current.label}</b></>}</nav>
      </header>
      <main className="ui-content" id="inhalt">{children}</main>
    </div>
  </div>;
}
