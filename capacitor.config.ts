import type { CapacitorConfig } from "@capacitor/cli";

// Native app shell for the Gymora member app (iPhone first, Android in phase 3).
// The shell loads the hosted Gymora web app, so login, API routes and updates stay in one place.
// GYMORA_APP_URL: the production address of the web app (https only), set before `npm run mobile:sync`.
// GYMORA_APP_ID: the bundle id registered in the Apple developer account.
const url = process.env.GYMORA_APP_URL?.trim();
if (url && !url.startsWith("https://")) throw new Error("GYMORA_APP_URL must start with https://");

const config: CapacitorConfig = {
  appId: process.env.GYMORA_APP_ID?.trim() || "ch.trifti.gymora",
  appName: "Gymora",
  // Shown only when no GYMORA_APP_URL was set at sync time.
  webDir: "mobile/www",
  ...(url ? { server: { url, cleartext: false } } : {}),
  ios: { contentInset: "automatic", limitsNavigationsToAppBoundDomains: false },
};

export default config;
