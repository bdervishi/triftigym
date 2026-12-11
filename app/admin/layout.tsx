import { PortalShell } from "@/components/portal-shell";
import { requirePortalRole } from "@/lib/auth";
import { PortalContent } from "@/components/portal-content";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const role = await requirePortalRole("admin");
  return <PortalShell kind="admin"><PortalContent area="admin" isAdmin={role === "platform_admin"}>{children}</PortalContent></PortalShell>;
}
