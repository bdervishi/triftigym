import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_MACHINES, DEMO_START, demoClock, demoLight, leaveOverdue, toggleMachine } from "@/lib/live-floor/showcase";

describe("Live Floor showcase on /coach", () => {
  it("has a cut-out figure for every machine", () => {
    for (const machine of DEMO_MACHINES) expect(existsSync(`public/szenen/kamera/${machine.id}.webp`)).toBe(true);
  });
  it("arrives, leaves, clears and is free again", () => {
    let visits = toggleMachine({}, "l1", 5);
    expect(demoLight(visits.l1, 30, 9)).toMatchObject({ light: "red", minutes: 4 });
    visits = toggleMachine(visits, "l1", 9);
    expect(demoLight(visits.l1, 30, 9).state).toBe("clearing");
    expect(demoLight(visits.l1, 30, 11).state).toBe("free");
    expect(demoLight(toggleMachine(visits, "l1", 12).l1, 30, 12).state).toBe("busy");
  });
  it("turns yellow at the limit and empties some minutes later", () => {
    expect(demoLight(DEMO_START.l3, 30, 6).state).toBe("overdue");
    expect(leaveOverdue(DEMO_START, 6)).toBe(DEMO_START);
    expect(leaveOverdue(DEMO_START, 14).l3).toEqual({ from: -24, until: 14 });
  });
  it("keeps the clock within a day", () => { expect(demoClock(0)).toBe("18:20"); expect(demoClock(345)).toBe("00:05"); });
});
