import { PortalShell } from "@/components/portal-shell";
import { requirePortalRole } from "@/lib/auth";
import { PortalContent } from "@/components/portal-content";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const role = await requirePortalRole("gym");
  return <PortalShell kind="gym"><PortalContent area="gym" isAdmin={role === "platform_admin"}>{children}</PortalContent></PortalShell>;
}
