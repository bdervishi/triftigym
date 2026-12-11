export type FraudSignal = {
  type: "duplicate_day" | "rapid_checkin" | "impossible_travel" | "invalid_qr";
  severity: "low" | "medium" | "high";
  blocksReward: boolean;
};

export function evaluateCheckinSignals(input: {
  alreadyRewardedToday: boolean;
  minutesSincePreviousCheckin?: number;
  distanceFromGymMetres?: number;
  qrValid: boolean;
}): FraudSignal[] {
  const signals: FraudSignal[] = [];
  if (input.alreadyRewardedToday) signals.push({ type: "duplicate_day", severity: "medium", blocksReward: true });
  if (input.minutesSincePreviousCheckin !== undefined && input.minutesSincePreviousCheckin < 45) {
    signals.push({ type: "rapid_checkin", severity: "medium", blocksReward: true });
  }
  if (input.distanceFromGymMetres !== undefined && input.distanceFromGymMetres > 2_000) {
    signals.push({ type: "impossible_travel", severity: "high", blocksReward: true });
  }
  if (!input.qrValid) signals.push({ type: "invalid_qr", severity: "high", blocksReward: true });
  return signals;
}
