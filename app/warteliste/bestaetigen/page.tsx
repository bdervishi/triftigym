import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { WaitlistConfirm } from "@/components/waitlist";
import "../waitlist.css";

// The address contains a personal token: not for search engines, and not passed on to other sites.
export const metadata: Metadata = { title: "Eintrag bestätigen", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <div className="marketing-site"><SiteHeader /><main className="wl"><WaitlistConfirm token={String((await searchParams).token ?? "")} /></main></div>;
}
