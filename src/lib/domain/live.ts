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

export type PlanState = "past-stop" | "at-target" | null;

/** Where the price sits against the plan: beyond the stop, at or beyond the target, or in between. */
export function planState(side: "long" | "short", price: number | undefined, stop?: number, target?: number): PlanState {
  if (price == null || !Number.isFinite(price)) return null;
  const long = side === "long";
  if (stop != null && (long ? price <= stop : price >= stop)) return "past-stop";
  if (target != null && (long ? price >= target : price <= target)) return "at-target";
  return null;
}

/** Planned reward ÷ risk from entry, stop and target, e.g. 2 for a 1:2 plan. Null without both, or a stop on the wrong side. */
export function plannedR(side: "long" | "short", entry: number, stop?: number, target?: number): number | null {
  if (stop == null || target == null) return null;
  const risk = side === "long" ? entry - stop : stop - entry;
  const reward = side === "long" ? target - entry : entry - target;
  return risk > 0 ? Math.round((reward / risk) * 100) / 100 : null;
}

/** Running P&L in R: the open P&L ÷ the money at risk to the planned stop. */
export function liveR(side: "long" | "short", entry: number, stop: number | undefined, qty: number, multiplier: number, pnl: number | null): number | null {
  if (stop == null || pnl == null) return null;
  const risk = (side === "long" ? entry - stop : stop - entry) * qty * (multiplier || 1);
  return risk > 0 ? Math.round((pnl / risk) * 100) / 100 : null;
}
