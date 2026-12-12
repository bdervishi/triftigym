"use client";

import { Activity, Camera, Home, MapPin, UserRound, WalletCards } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { memberNav } from "@/lib/demo/data";

const icons = { Home, MapPin, Camera, Activity, WalletCards, UserRound };

export function MemberNav() {
  const pathname = usePathname();
  return <nav className="bottom-nav" aria-label="Member navigation"><div className="bottom-nav-inner">
    {memberNav.map((item) => {
      const Icon = icons[item.icon as keyof typeof icons];
      const active = item.href === "/member" ? pathname === item.href : pathname.startsWith(item.href);
      return <Link href={item.href} className={`nav-item ${active ? "active" : ""}`} key={item.href}><Icon /><span>{item.label}</span></Link>;
    })}
  </div></nav>;
}
