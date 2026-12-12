"use client";

import { BarChart3, Building2, ChartNoAxesCombined, CreditCard, Flag, LayoutDashboard, MapPin, ReceiptText, Settings, ShieldAlert, Users, WalletCards, Camera, QrCode } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/brand";
import { isDemoMode } from "@/lib/demo/mode";

const iconMap = { LayoutDashboard, Users, MapPin, WalletCards, ReceiptText, Settings, Building2, CreditCard, ShieldAlert, BarChart3, ChartNoAxesCombined, Flag, Camera, QrCode };
const gymItems = [
  ["Dashboard", "/gym", "LayoutDashboard"], ["Live Floor", "/gym/live-floor", "Camera"], ["QR-Check-in", "/gym/qr", "QrCode"], ["Check-ins", "/gym/checkins", "MapPin"], ["Members", "/gym/members", "Users"], ["Revenue", "/gym/revenue", "ChartNoAxesCombined"], ["Payouts", "/gym/payouts", "WalletCards"], ["Gym profile", "/gym/profile", "Building2"], ["Settings", "/gym/settings", "Settings"],
] as const;
const adminItems = [
  ["Dashboard", "/admin", "LayoutDashboard"], ["Live Floor", "/admin/live-floor", "Camera"], ["Pitches", "/admin/pitches", "Flag"], ["Akquise & Leads", "/admin/leads", "Building2"], ["Gyms", "/admin/gyms", "Building2"], ["Members", "/admin/members", "Users"], ["Memberships", "/admin/memberships", "CreditCard"], ["Rewards", "/admin/rewards", "WalletCards"], ["Payments", "/admin/payments", "ReceiptText"], ["Payouts", "/admin/payouts", "ChartNoAxesCombined"], ["Fraud", "/admin/fraud", "ShieldAlert"], ["Analytics", "/admin/analytics", "BarChart3"], ["Settings", "/admin/settings", "Settings"],
] as const;

export function PortalShell({ kind, children }: { kind: "gym" | "admin"; children: React.ReactNode }) {
  const pathname = usePathname();
  const items = kind === "gym" ? gymItems : adminItems;
  return <div className="portal"><aside className="portal-aside"><Brand href={kind === "gym" ? "/gym" : "/admin"} /><nav className="portal-nav" aria-label={`${kind} navigation`}>
    {items.map(([label, href, icon]) => { const Icon = iconMap[icon]; const active = href === `/${kind}` ? pathname === href : pathname.startsWith(href); return <Link className={active ? "active" : ""} href={href} key={href}><Icon /><span>{label}</span></Link>; })}
  </nav><p className="portal-bottom">{kind === "admin" ? "GYMORA PLATFORM\nOperated by Trifti GmbH" : "URBAN ATHLETICS\nPartner since 2026"}</p></aside>
    <main className="portal-main"><header className="portal-header"><h1>{kind === "admin" ? "Gymora Platform" : "Gymora Partnerportal"}</h1><div style={{ display: "flex", alignItems: "center", gap: 10 }}><span className={`status ${isDemoMode ? "warn" : "good"}`}>{isDemoMode ? "Demo" : "Verbunden"}</span><Link href="/" className="text-link">Zur Website ↗</Link></div></header><nav className="portal-mobile-nav" aria-label="Mobile Portalnavigation">{items.map(([label, href]) => <Link key={href} href={href} className={pathname === href ? "active" : ""}>{label}</Link>)}</nav>{children}</main></div>;
}
