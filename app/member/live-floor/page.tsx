import type { Metadata } from "next";
import { LiveFloorBoard } from "@/components/live-floor-board";
import "@/app/live-floor.css";
export const metadata: Metadata = { title: "Freie Geräte" };
export default function Page() { return <div className="mx-page"><LiveFloorBoard audience="member" /></div>; }
