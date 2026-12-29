import Link from "next/link";
import { Brand } from "@/components/brand";

export function SiteHeader({ action = { label: "Partner werden", href: "/partners" } }: { action?: { label: string; href: string } }) {
  return <header className="marketing-nav"><Brand href="/" /><nav aria-label="Hauptnavigation"><Link href="/#how-it-works">So funktioniert’s</Link><Link href="/#usp">Freie Geräte</Link><Link href="/rundgang/beispiel">Rundgang</Link><Link href="/partners">Für Studios</Link></nav><div className="marketing-nav-actions"><Link href="/login" className="login-link">Anmelden</Link><Link className="button button-lime" href={action.href}>{action.label}</Link></div></header>;
}
