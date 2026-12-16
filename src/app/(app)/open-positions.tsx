"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, PnL } from "@/components/ui/display";
import { fmtPrice } from "@/lib/display";
import { ago, runningPnl } from "@/lib/domain/live";
import type { Currency } from "@/lib/format";
import { useDeltaPrices, useStockPrices } from "@/lib/market/use-delta-prices";

export interface OpenRow {
  id: string;
  label: string;
  symbol: string;
  side: "long" | "short";
  openQty: number;
  openCash: number;
  multiplier: number;
  avgEntry: number;
  /** A stock (not an option): stock prices cover only these. */
  stock?: boolean;
}

/**
 * Open trades with running P&L from a live price: Delta's mark price, or the
 * latest US stock price. Which positions are open comes from the last sync or
 * import, so the card says how old that is.
 */
export function OpenPositions({
  rows,
  currency,
  feed,
  rate,
  syncedAt,
  syncFailed,
}: {
  rows: OpenRow[];
  currency: Currency;
  /** Where live prices come from; null when this broker has none here. */
  feed: "delta" | "stocks" | null;
  /** Delta USD → account currency. */
  rate: number;
  syncedAt?: string;
  syncFailed?: boolean;
}) {
  const symbols = rows.map((r) => r.symbol);
  const delta = useDeltaPrices(feed === "delta" ? symbols : [], rate);
  const stocks = useStockPrices(feed === "stocks" ? rows.filter((r) => r.stock).map((r) => r.symbol) : []);
  const { prices, failed, notConfigured } = feed === "stocks" ? stocks : delta;
  const live = feed != null && !notConfigured;
  // Re-render "synced N min ago" every half minute.
  const [, setNow] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const pnls = rows.map((r) => (prices[r.symbol] ? runningPnl(r, prices[r.symbol].price) : null));
  const known = pnls.filter((p): p is number => p != null);
  const total = known.length === rows.length && rows.length > 1 ? known.reduce((a, b) => a + b, 0) : null;
  const status = !live ? null : failed ? "Live prices unavailable" : known.length ? "Live" : "Connecting…";

  return (
    <Card className="flex flex-col gap-1 p-0 md:p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
        <h2 className="flex items-center gap-2 text-lg text-fg">
          Open positions
          {status && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
              {status === "Live" && <span aria-hidden className="size-2 rounded-pill bg-profit motion-safe:animate-pulse" />}
              {status}
            </span>
          )}
        </h2>
        {total != null && (
          <span className="flex items-baseline gap-2 text-sm text-muted">
            Total <PnL amount={total} currency={currency} />
          </span>
        )}
      </div>
      <ul>
        {rows.map((r, i) => {
          const p = prices[r.symbol];
          const pnl = pnls[i];
          return (
            <li key={r.id} className="border-t border-border first:border-0">
              <Link href={`/trades/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-fg">{r.label}</span>
                    <Badge tone={r.side === "long" ? "accent" : "neutral"}>{r.side === "long" ? "Long" : "Short"}</Badge>
                  </span>
                  <span className="text-xs text-muted num">
                    {r.openQty} @ {fmtPrice(r.avgEntry, currency)}
                    {p && <> · now {fmtPrice(p.price, currency)}</>}
                  </span>
                </span>
                {pnl != null ? (
                  <PnL amount={pnl} currency={currency} size="lg" />
                ) : (
                  <span className="text-right text-xs text-subtle">
                    {!live || (feed === "stocks" && !r.stock) ? "No live price" : failed ? "No price" : "…"}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-4 py-3 text-xs text-subtle md:px-5">
        {feed === "delta" ? (
          <>
            Running P&L before fees and funding, at Delta&apos;s mark price{currency === "INR" ? ", in ₹ at ×85" : ""}. Positions as of the last sync
            {syncFailed ? " (the last one failed, so this may be out of date)" : syncedAt ? ` (${ago(syncedAt)})` : ""}
            {" · "}
            <Link href="/import" className="text-accent hover:underline">
              Sync status
            </Link>
          </>
        ) : notConfigured ? (
          <>Live stock prices aren&apos;t set up yet: they need a free Finnhub API key added on the server (FINNHUB_API_KEY). Positions as of your last import.</>
        ) : feed === "stocks" ? (
          <>Running P&L before fees, at the latest US stock price (Finnhub, every 15 s while this page is open). Positions as of your last import.</>
        ) : (
          <>Open positions from your imports.</>
        )}
      </p>
    </Card>
  );
}
