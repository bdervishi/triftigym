import type { Metadata } from "next";
import { LiveFloorBoard } from "@/components/live-floor-board";
export const metadata: Metadata = { title: "Live Floor" };
export default function Page() { return <LiveFloorBoard audience="admin" />; }
