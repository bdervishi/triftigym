import { Bell } from "lucide-react";
import { Brand } from "@/components/brand";
import { MemberNav } from "@/components/member-nav";
import { AccountActions } from "@/components/account-actions";

export function MemberShell({ children }: { children: React.ReactNode }) {
  return <div className="app-bg"><header className="app-top"><div className="app-top-inner"><Brand href="/member" /><AccountActions /></div></header>{children}<MemberNav /></div>;
}
