/*
 * Robinhood's activity report has dates only. Exact execution times come from
 * Robinhood's order history (read through Claude's Robinhood connector); this
 * matches each imported fill to one execution: same symbol, side and quantity
 * on the same New York date, closest price first. Unmatched fills keep their date.
 */
import { formatInZone } from "../domain/time.ts";

export interface Execution {
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  price: number;
  time: string; // ISO UTC
}

export interface FillRef {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  qty: number;
  price: number;
  time: string;
}

const nyDate = (iso: string) => formatInZone(iso, "America/New_York", { year: "numeric", month: "2-digit", day: "2-digit" });

export function matchTimes(fills: FillRef[], executions: Execution[]): { updates: { id: string; time: string }[]; unmatched: FillRef[]; unused: Execution[] } {
  const free = executions.map((e) => ({ ...e, date: nyDate(e.time), used: false }));
  const updates: { id: string; time: string }[] = [];
  const unmatched: FillRef[] = [];
  for (const f of fills) {
    const date = nyDate(f.time);
    const best = free
      .filter((e) => !e.used && e.symbol === f.symbol && e.side === f.side && e.date === date && Math.abs(e.qty - f.qty) < 1e-6)
      .sort((a, b) => Math.abs(a.price - f.price) - Math.abs(b.price - f.price))[0];
    if (!best) {
      unmatched.push(f);
      continue;
    }
    best.used = true;
    if (best.time !== f.time) updates.push({ id: f.id, time: best.time });
  }
  return { updates, unmatched, unused: free.filter((e) => !e.used).map(({ date: _d, used: _u, ...e }) => e) };
}
