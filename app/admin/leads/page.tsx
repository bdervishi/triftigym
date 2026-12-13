import type { Metadata } from "next";
import { LeadWorkspace } from "@/components/lead-workspace";
import { CameraRequestsNotice } from "@/components/portal/camera-requests-notice";
import "./leads.css";
export const metadata: Metadata = { title: "Akquise & Leads" };
export default function LeadsPage() { return <><CameraRequestsNotice /><LeadWorkspace /></>; }
