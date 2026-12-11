"use client";
import { usePathname } from "next/navigation";
import { LiveArea } from "@/components/live-area";
export function AdminContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return pathname === "/admin/pitches" ? children : <LiveArea area="admin" />;
}
