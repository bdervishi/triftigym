import type { Metadata } from "next";
import { GymPageView } from "@/components/portal/gym-page-view";

export const metadata: Metadata = { title: "Studio" };
export default async function MemberGymPage({ params }: { params: Promise<{ id: string }> }) {
  return <div className="mx-page"><GymPageView id={(await params).id} /></div>;
}
