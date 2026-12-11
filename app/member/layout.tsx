import { MemberShell } from "@/components/member-shell";
import { requirePortalRole } from "@/lib/auth";
import { PortalContent } from "@/components/portal-content";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const role = await requirePortalRole("member");
  return <MemberShell><PortalContent area="member" isAdmin={role === "platform_admin"}>{children}</PortalContent></MemberShell>;
}
