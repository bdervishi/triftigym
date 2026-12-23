"use client";
import { errorText } from "@/lib/error-text";
import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import { Card } from "@/components/portal/ui";
import { usePresentation } from "@/components/presentation-context";
import { demoSummary } from "@/lib/portal/demo-data";
import { BALANCE_VALID_MONTHS } from "@/lib/legal";
import { formatDate, formatMoney } from "@/lib/portal/format";
import { nextDeduction, walletBalance, type RewardWallet } from "@/lib/portal/wallet";

/** Member wallet: open balance, the next deduction from the subscription invoice and past deductions. */
export function WalletCard() {
  const presenting = usePresentation();
  const [wallet, setWallet] = useState<RewardWallet | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (presenting) { setWallet((demoSummary("member") as { wallet: RewardWallet }).wallet); return; }
    setWallet(null);
    const controller = new AbortController();
    fetch("/api/billing/wallet", { signal: controller.signal, cache: "no-store" })
      .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error); setWallet(body.wallet); })
      .catch(failure => { if (failure.name !== "AbortError") setError(errorText(failure, "Dein Guthaben konnte nicht geladen werden.")); });
    return () => controller.abort();
  }, [presenting]);
  if (error) return <p role="alert" className="ui-alert tone-alert">{error}</p>;
  if (!wallet) return null;
  const currency = wallet.membership?.currency ?? wallet.balances[0]?.currency ?? "CHF";
  const balance = walletBalance(wallet, currency);
  const next = nextDeduction(wallet);
  return <Card className="mx-wallet">
    <p className="mx-wallet-label">Dein Guthaben</p>
    <strong className="mx-wallet-value">{formatMoney(balance, currency)}</strong>
    <p className="mx-wallet-next">{next
      ? <>Am {formatDate(next.date)} ziehen wir nach heutigem Stand <b>{formatMoney(next.amount, next.currency)}</b> von deiner Abo-Rechnung ab.{next.rest > 0 ? ` ${formatMoney(next.rest, next.currency)} bleiben für den Folgemonat stehen.` : ""}</>
      : wallet.membership?.ends_at ? <>Dein Abo endet am {formatDate(wallet.membership.ends_at)}. Bis dahin kommt keine weitere Rechnung, von der wir das Guthaben abziehen können.{balance > 0 && <> Danach bleibt es {BALANCE_VALID_MONTHS} Monate gültig, falls du ein neues Abo abschliesst.</>}</>
      : wallet.membership ? "Was du mit gültigen Trainings sammelst, ziehen wir von deiner nächsten Abo-Rechnung ab."
      : balance > 0 && wallet.expires_at ? <>Dein Guthaben ist noch bis {formatDate(wallet.expires_at)} gültig. Mit einem neuen Abo ziehen wir es wieder von deinen Rechnungen ab.</>
      : "Guthaben ziehen wir von der Monatsrechnung eines laufenden Abos ab. Zurzeit hast du keines."}</p>
    {wallet.deductions.length > 0 && <><h3>Abzüge</h3><ul className="mx-list">{wallet.deductions.map(row => <li key={row.id}>
      <span className="mx-list-icon"><ReceiptText size={16} /></span>
      <div><b>{row.status === "returned" ? "Rechnung storniert, zurückgebucht" : "Von der Abo-Rechnung abgezogen"}</b><small>{formatDate(row.created_at)}</small></div>
      <span className="mx-wallet-amount">{row.status === "returned" ? formatMoney(0, row.currency) : `− ${formatMoney(row.amount, row.currency)}`}</span>
    </li>)}</ul></>}
  </Card>;
}
