import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/brand";
export function SiteHeader() {
  return <header className="marketing-nav"><Brand href="/" /><nav aria-label="Hauptnavigation"><Link href="/#how-it-works">So funktioniert’s</Link><Link href="/#usp">Warum Gymora</Link><Link href="/#gyms">Gyms entdecken</Link><Link href="/partners">Für Partner</Link></nav><div className="marketing-nav-actions"><Link href="/login" className="login-link">Login</Link><Link className="button button-lime" href="/partners">Partner werden <ArrowUpRight size={17} /></Link></div></header>;
}
