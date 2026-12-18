import { Capacitor, registerPlugin } from "@capacitor/core";
import type { HealthExportTraining } from "@/lib/health-export";

// Bridge to the native plugin "GymoraHealth" (mobile/plugins/gymora-health). Only present inside the Gymora app.
export type HealthAuthorization = "authorized" | "denied" | "not_determined" | "unavailable";
export type SaveResult = { saved: string[]; skipped: string[]; failed: Array<{ id: string; code: string; message?: string }> };

export interface GymoraHealthPlugin {
  isAvailable(): Promise<{ available: boolean; platform: "ios" | "android" }>;
  authorizationStatus(): Promise<{ status: HealthAuthorization }>;
  requestAuthorization(): Promise<{ status: HealthAuthorization }>;
  saveTrainings(options: { trainings: HealthExportTraining[] }): Promise<SaveResult>;
}

export const GymoraHealth = registerPlugin<GymoraHealthPlugin>("GymoraHealth");

/** True inside the Gymora app with the health plugin built in; false in any browser. */
export function hasNativeHealth(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("GymoraHealth");
}

/** Name of the health app on this device, for texts. */
export function healthAppName(): string {
  return Capacitor.getPlatform() === "android" ? "Health Connect" : "Apple Health";
}
