/** Result of the my_reward_wallet() database function (migrations 0029 and 0034). */
export type RewardWallet = {
  balances: Array<{ currency: string; amount: number | string }>;
  deductions: Array<{ id: string; amount: number | string; currency: string; status: "reserved" | "applied" | "returned"; created_at: string }>;
  membership: { renews_at: string | null; ends_at: string | null; price: number | string; currency: string } | null;
  /** When an open balance lapses; only after the last subscription has ended. */
  expires_at?: string | null;
};

export const walletBalance = (wallet: RewardWallet, currency: string) =>
  Number(wallet.balances.find(entry => entry.currency === currency)?.amount ?? 0);

/** What the next renewal takes from the wallet and what stays for the month after. */
export function nextDeduction(wallet: RewardWallet) {
  const plan = wallet.membership;
  if (!plan?.renews_at) return null;
  const balance = walletBalance(wallet, plan.currency);
  if (balance <= 0) return null;
  const amount = Math.min(balance, Number(plan.price));
  return { date: plan.renews_at, currency: plan.currency, amount, rest: Math.round((balance - amount) * 100) / 100 };
}
