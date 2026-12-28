import type { Metadata } from "next";
import { WaitlistAdmin } from "@/components/waitlist-admin";
export const metadata: Metadata = { title: "Warteliste" };
export default function AdminWaitlistPage() { return <WaitlistAdmin />; }
