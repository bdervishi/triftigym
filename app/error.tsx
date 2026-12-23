"use client";

import { useEffect } from "react";

const RETRY_SECONDS = 30;

/** Shown when a page could not be loaded, e.g. while the database does not answer. Tries again by itself, so a display in a studio recovers without anybody touching it. */
export default function ErrorPage() {
  useEffect(() => {
    const timer = setTimeout(() => window.location.reload(), RETRY_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  return <main className="member-main" role="alert">
    <h1>Kurz nicht erreichbar</h1>
    <p>Die Seite konnte gerade nicht geladen werden. Wir versuchen es in {RETRY_SECONDS} Sekunden automatisch erneut.</p>
    <p><button className="button button-lime" onClick={() => window.location.reload()}>Jetzt neu laden</button></p>
  </main>;
}
