import type { Metadata } from "next";
import { LeadWorkspace } from "@/components/lead-workspace";
import "./leads.css";
export const metadata: Metadata = { title: "Akquise & Leads" };
export default function LeadsPage() { return <LeadWorkspace />; }
