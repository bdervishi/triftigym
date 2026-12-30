"use client";

import { Activity, Camera, Home, MapPin, UserRound, WalletCards } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { memberNav } from "@/lib/demo/data";
import { useGlide } from "@/lib/motion";

const icons = { Home, MapPin, Camera, Activity, WalletCards, UserRound };

/** "bottom" is the thumb bar on phones, "top" the inline navigation on wider screens. */
export function MemberNav({ variant = "bottom" }: { variant?: "bottom" | "top" }) {
  const pathname = usePathname();
  const box = useGlide<HTMLDivElement>(pathname);
  const links = memberNav.map((item) => {
    const Icon = icons[item.icon as keyof typeof icons];
    const active = item.href === "/member" ? pathname === item.href : pathname.startsWith(item.href);
    return <Link href={item.href} className={`mx-nav-item ${active ? "is-active" : ""}`} aria-current={active ? "page" : undefined} key={item.href}><Icon /><span>{item.label}</span></Link>;
  });
  if (variant === "top") return <nav ref={box} className="mx-nav-top" aria-label="Mitgliederbereich">{links}</nav>;
  return <nav className="mx-nav-bottom" aria-label="Mitgliederbereich"><div ref={box}>{links}</div></nav>;
}
