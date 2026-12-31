import type { NextConfig } from "next";

/** Sent with every answer. Nobody may put our pages into theirs, so a login or a portal can never lie invisibly under foreign buttons. */
const PROTECTION = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  headers: async () => [
    { source: "/:path*", headers: PROTECTION },
    // Pictures, films and the rules of the game: a day without asking again, then renewed in the background.
    { source: "/:folder(filme|szenen|helden|vorschau|branding|spiel|stadt)/:file+", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
  ],
};

export default nextConfig;
