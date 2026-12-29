import Link from "next/link";
import { Brand } from "@/components/brand";
import { OriginLink } from "@/components/origin-link";

export function SiteHeader({ action = { label: "Partner werden", href: "/partners" } }: { action?: { label: string; href: string } }) {
  return <header className="marketing-nav"><Brand href="/" /><nav aria-label="Hauptnavigation"><OriginLink href="/#how-it-works">So funktioniert’s</OriginLink><OriginLink href="/#usp">Freie Geräte</OriginLink><OriginLink href="/rundgang/beispiel">Rundgang</OriginLink><Link href="/partners">Für Studios</Link></nav><div className="marketing-nav-actions"><Link href="/login" className="login-link">Anmelden</Link><OriginLink className="button button-lime" href={action.href}>{action.label}</OriginLink></div></header>;
}
