"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, Card, PnL } from "@/components/ui/display";
import { fmtPrice } from "@/lib/display";
import { ago, runningPnl } from "@/lib/domain/live";
import type { Currency } from "@/lib/format";
import { useDeltaPrices } from "@/lib/market/use-delta-prices";

export interface OpenRow {
  id: string;
  label: string;
  symbol: string;
  side: "long" | "short";
  openQty: number;
  openCash: number;
  multiplier: number;
  avgEntry: number;
}

/**
 * Open trades with running P&L from Delta's live price. Which positions are
 * open comes from the last sync, so the card says how old that is.
 */
export function OpenPositions({
  rows,
  currency,
  rate,
  live,
  syncedAt,
  syncFailed,
}: {
  rows: OpenRow[];
  currency: Currency;
  /** Delta USD → account currency; null when this broker has no live prices here. */
  rate: number | null;
  live: boolean;
  syncedAt?: string;
  syncFailed?: boolean;
}) {
  const { prices, failed } = useDeltaPrices(live && rate ? rows.map((r) => r.symbol) : [], rate ?? 1);
  // Re-render "synced N min ago" every half minute.
  const [, setNow] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const pnls = rows.map((r) => (prices[r.symbol] ? runningPnl(r, prices[r.symbol].price) : null));
  const known = pnls.filter((p): p is number => p != null);
  const total = known.length === rows.length && rows.length > 1 ? known.reduce((a, b) => a + b, 0) : null;
  const status = !live || !rate ? null : failed ? "Live prices unavailable" : known.length ? "Live" : "Connecting…";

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
                  <span className="text-right text-xs text-subtle">{!rate ? "Live price waits for Schwab" : failed ? "No price" : "…"}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="border-t border-border px-4 py-3 text-xs text-subtle md:px-5">
        {rate ? "Running P&L before fees and funding, at Delta's mark price" : "Open positions from your imports"}
        {rate && currency === "INR" ? ", in ₹ at ×85" : ""}. Positions as of the last sync
        {syncFailed ? " (the last one failed, so this may be out of date)" : syncedAt ? ` (${ago(syncedAt)})` : ""}
        {" · "}
        <Link href="/import" className="text-accent hover:underline">
          Sync status
        </Link>
      </p>
    </Card>
  );
}
