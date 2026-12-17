import type { Metadata } from "next";
import { LiveFloorBoard } from "@/components/live-floor-board";
import "@/app/live-floor.css";
export const metadata: Metadata = { title: "Live Floor" };
export default function Page() { return <LiveFloorBoard audience="admin" />; }
