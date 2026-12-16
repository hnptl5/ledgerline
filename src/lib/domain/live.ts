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
