"use client";

import { PnL } from "@/components/ui/display";
import { fmtPrice } from "@/lib/display";
import { runningPnl } from "@/lib/domain/live";
import type { Currency } from "@/lib/format";
import { useDeltaPrices } from "@/lib/market/use-delta-prices";

/** Running P&L of an open Delta trade, from the live mark price. */
export function LivePnl({
  symbol,
  side,
  openQty,
  openCash,
  multiplier,
  currency,
  rate,
}: {
  symbol: string;
  side: "long" | "short";
  openQty: number;
  openCash: number;
  multiplier: number;
  currency: Currency;
  rate: number;
}) {
  const { prices, failed } = useDeltaPrices([symbol], rate);
  const p = prices[symbol];
  const pnl = p ? runningPnl({ side, openQty, openCash, multiplier }, p.price) : null;
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="inline-flex items-center gap-1.5 text-xs text-muted">
        {pnl != null && <span aria-hidden className="size-2 rounded-pill bg-profit motion-safe:animate-pulse" />}
        Running P&L
      </span>
      {pnl != null ? (
        <PnL amount={pnl} currency={currency} size="xl" />
      ) : (
        <span className="text-xl text-subtle">{failed ? "No live price" : "…"}</span>
      )}
      <span className="text-xs text-subtle num">
        {p ? <>now {fmtPrice(p.price, currency)} · </> : null}before fees
      </span>
    </div>
  );
}
