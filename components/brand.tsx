import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { OriginLink } from "@/components/origin-link";

export function Brand({ href = "/" }: { href?: string }) {
  return <OriginLink className="brand" href={href} aria-label="Gymora – Startseite">
    <Image className="gymora-logo gymora-logo-default" src="/branding/gymora-logo.svg" alt="GYMORA – TRAIN. EARN. REPEAT." width={1348} height={280} priority unoptimized />
    <Image className="gymora-logo gymora-logo-light" src="/branding/gymora-logo.svg#on-dark" alt="" aria-hidden="true" width={1348} height={280} priority unoptimized />
  </OriginLink>;
}

export function ArrowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link className="text-link" href={href}>{children}<ArrowUpRight /></Link>;
}
