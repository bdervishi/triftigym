import { LandingPage } from "@/components/landing-page";
import { salesOpenPublic } from "@/lib/sales";

/** The switch in Admin > Warteliste refreshes this page at once; otherwise it is read again every five minutes. */
export const revalidate = 300;

export default async function HomePage() { return <LandingPage salesOpen={await salesOpenPublic()} />; }
