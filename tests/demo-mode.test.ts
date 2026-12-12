import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
async function mode(value: string | undefined) {
  if (value === undefined) vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined as unknown as string);
  else vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", value);
  vi.resetModules();
  return (await import("@/lib/demo/mode")).isDemoMode;
}

describe("demo mode", () => {
  it("is off unless explicitly enabled", async () => {
    expect(await mode(undefined)).toBe(false);
    expect(await mode("")).toBe(false);
    expect(await mode("false")).toBe(false);
    expect(await mode("TRUE")).toBe(false);
  });
  it("is on only for the exact value true", async () => {
    expect(await mode("true")).toBe(true);
  });
});
