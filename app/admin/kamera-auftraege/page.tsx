import type { Metadata } from "next";
import { CameraOrdersAdmin } from "@/components/portal/camera-orders-admin";
export const metadata: Metadata = { title: "Kamera-Aufträge" };
export default function AdminCameraOrdersPage() { return <CameraOrdersAdmin />; }
