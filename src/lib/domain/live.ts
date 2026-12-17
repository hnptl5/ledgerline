import type { Trade } from "./types.ts";

/**
 * Running P&L of an open trade at `price`, before fees and funding, in the
 * account's currency: cash paid or received so far plus what the units still
 * held are worth. Partial exits already taken are included.
 * Null when the trade is closed or `price` isn't a usable number.
 */
export function runningPnl(t: Pick<Trade, "side" | "openQty" | "openCash" | "multiplier">, price: number): number | null {
  if (!t.openQty || t.openCash == null || !Number.isFinite(price) || price <= 0) return null;
  const held = t.side === "long" ? t.openQty : -t.openQty;
  return Math.round((t.openCash + held * price * (t.multiplier || 1)) * 100) / 100;
}

/** "just now", "4 min ago", "2 h ago", "3 days ago". */
export function ago(iso: string | undefined, now = Date.now()): string | undefined {
  if (!iso) return undefined;
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return undefined;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/*
 * A trade's plan is in money, not prices: stop = the most you mean to lose on
 * the trade, target = what you aim to make (LMND: risk $50 to make $150).
 */
export type PlanState = "past-stop" | "at-target" | null;

/** Past the stop once the loss reaches the planned risk; at target once the profit reaches the planned reward. */
export function planState(pnl: number | null, stop?: number, target?: number): PlanState {
  if (pnl == null || !Number.isFinite(pnl)) return null;
  if (stop != null && stop > 0 && pnl <= -stop) return "past-stop";
  if (target != null && target > 0 && pnl >= target) return "at-target";
  return null;
}

/** Planned reward ÷ risk, e.g. 3 for risk $50 to make $150. */
export function plannedR(stop?: number, target?: number): number | null {
  return stop != null && stop > 0 && target != null ? Math.round((target / stop) * 100) / 100 : null;
}

/** P&L in R: P&L ÷ the money planned at risk. */
export function liveR(pnl: number | null, stop?: number): number | null {
  return pnl != null && stop != null && stop > 0 ? Math.round((pnl / stop) * 100) / 100 : null;
}

/** The price at which a position of `qty` from `entry` makes (or, negative, loses) `amount`: draws the plan on a chart. */
export function priceForPnl(side: "long" | "short", entry: number, qty: number, multiplier: number, amount: number): number | undefined {
  const per = qty * (multiplier || 1);
  if (!(per > 0) || !Number.isFinite(amount)) return undefined;
  const p = side === "long" ? entry + amount / per : entry - amount / per;
  return p > 0 ? p : undefined;
}
