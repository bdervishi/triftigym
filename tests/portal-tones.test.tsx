import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { KpiGrid, needsAttention } from "@/components/portal/ui";
import { statusInfo } from "@/lib/portal/status";

describe("signal colour in the portal", () => {
  it("marks a figure only when somebody has to act and there is something to do", () => {
    expect(needsAttention({ tone: "alert", value: "3" })).toBe(true);
    expect(needsAttention({ tone: "warn", value: "CHF 12.50" })).toBe(true);
    expect(needsAttention({ tone: "alert", value: "0" })).toBe(false);
    expect(needsAttention({ tone: "warn", value: "CHF 0.00" })).toBe(false);
    expect(needsAttention({ tone: "warn", value: "—" })).toBe(false);
    expect(needsAttention({ tone: "good", value: "3" })).toBe(false);
    expect(needsAttention({ value: 3 })).toBe(false);
  });

  it("keeps the figures readable in order", () => {
    const html = renderToStaticMarkup(<KpiGrid items={[{ label: "Gesamt", value: 7 }, { label: "Offen", value: 2, tone: "warn" }]} />);
    expect(html.indexOf("Gesamt")).toBeLessThan(html.indexOf("Offen"));
    expect(html.match(/is-attention/g)).toHaveLength(1);
  });

  it("uses the signal colour for open work, not for what is over", () => {
    const signal = (vocabulary: string, value: string) => ["warn", "alert"].includes(statusInfo(vocabulary, value).tone);
    for (const [vocabulary, value] of [["application", "new"], ["gym", "pending"], ["review", "open"], ["payout", "failed"], ["membership", "past_due"]]) expect(signal(vocabulary, value), value).toBe(true);
    for (const [vocabulary, value] of [["application", "rejected"], ["gym", "suspended"], ["review", "resolved"], ["payout", "paid"], ["membership", "cancelled"], ["checkin", "invalid"], ["reward", "reversed"]]) expect(signal(vocabulary, value), value).toBe(false);
  });
});
