import { PortalShell } from "@/components/portal-shell";
import { PortalContent } from "@/components/portal-content";
import { requireInstaller } from "@/lib/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const { admin } = await requireInstaller();
  return <PortalShell kind="installer"><PortalContent area="installer" isAdmin={admin}>{children}</PortalContent></PortalShell>;
}
