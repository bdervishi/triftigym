import { Brand } from "@/components/brand";
import { MemberNav } from "@/components/member-nav";
import { AccountActions } from "@/components/account-actions";
import { HealthExportAutoSync } from "@/components/health-export-auto-sync";

export function MemberShell({ children }: { children: React.ReactNode }) {
  return <div className="mx-shell">
    <header className="mx-top"><div className="mx-top-inner"><Brand href="/member" /><MemberNav variant="top" /><AccountActions /></div></header>
    <main className="mx-body" id="inhalt">{children}</main>
    <MemberNav variant="bottom" />
    <HealthExportAutoSync />
  </div>;
}
