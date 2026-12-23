"use client";
import { useState } from "react";
import Link from "next/link";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";
import { isDemoMode } from "@/lib/demo/mode";
export function AccountActions() {
  const [error, setError] = useState("");
  // Only this device: signing out on the phone must not switch off the QR code on the reception tablet.
  async function signOut() {
    try { const { error } = await createBrowserSupabaseClient().auth.signOut({ scope: "local" }); if (error) throw error; window.location.assign("/login"); }
    catch { setError("Abmelden fehlgeschlagen. Bitte erneut versuchen."); }
  }
  if (isDemoMode) return <Link href="/">Website ↗</Link>;
  return <div><button className="button button-outline button-sm" onClick={signOut}>Abmelden</button>{error && <span role="alert">{error}</span>}</div>;
}
