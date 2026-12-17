import type { Trade } from "./types";

/**
 * Money tied up in a trade: the largest position held, valued at the average
 * entry price. Stocks: cost of the biggest holding. Options: premium (× 100).
 * Futures and perpetuals: full position value (contracts × contract size ×
 * price), not the margin put up. In the account's currency.
 */
export function capitalUsed(t: Pick<Trade, "maxQty" | "avgEntry" | "multiplier">): number {
  const v = Math.abs(t.maxQty) * Math.abs(t.avgEntry) * (t.multiplier || 1);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

/**
 * Your own money in the trade: for leveraged futures the most margin the
 * position held (from Delta); otherwise the same as capitalUsed.
 */
export function ownCapital(t: Pick<Trade, "maxQty" | "avgEntry" | "multiplier" | "margin">): number {
  return t.margin != null && t.margin > 0 ? Math.round(t.margin * 100) / 100 : capitalUsed(t);
}

/** Net P&L as a share of your own capital (0.05 = 5%); null while open or with no capital. */
export function returnOnCapital(t: Pick<Trade, "maxQty" | "avgEntry" | "multiplier" | "margin" | "netPnl" | "closedAt">): number | null {
  const c = ownCapital(t);
  return t.closedAt && c > 0 ? t.netPnl / c : null;
}
