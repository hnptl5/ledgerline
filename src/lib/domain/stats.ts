import type { Trade } from "./types.ts";

export interface Stats {
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  netPnl: number;
  grossPnl: number;
  fees: number;
  funding: number;
  winRate: number | null; // 0..1
  avgWin: number | null;
  avgLoss: number | null; // negative
  profitFactor: number | null; // null when no losses
  expectancy: number | null;
  maxDrawdown: number; // <= 0
  bestTrade: number | null;
  worstTrade: number | null;
}

/** Stats over closed trades only. */
export function computeStats(all: Trade[]): Stats {
  const trades = all.filter((t) => t.closedAt).sort((a, b) => (a.closedAt! < b.closedAt! ? -1 : 1));
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl < 0);
  const sum = (xs: Trade[], f: (t: Trade) => number) => xs.reduce((s, t) => s + f(t), 0);
  const winSum = sum(wins, (t) => t.netPnl);
  const lossSum = sum(losses, (t) => t.netPnl);
  const net = sum(trades, (t) => t.netPnl);

  let peak = 0;
  let equity = 0;
  let maxDrawdown = 0;
  for (const t of trades) {
    equity += t.netPnl;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.min(maxDrawdown, equity - peak);
  }

  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: trades.length - wins.length - losses.length,
    netPnl: net,
    grossPnl: sum(trades, (t) => t.grossPnl),
    fees: sum(trades, (t) => t.fees),
    funding: sum(trades, (t) => t.funding),
    winRate: trades.length ? wins.length / trades.length : null,
    avgWin: wins.length ? winSum / wins.length : null,
    avgLoss: losses.length ? lossSum / losses.length : null,
    profitFactor: losses.length ? winSum / Math.abs(lossSum) : null,
    expectancy: trades.length ? net / trades.length : null,
    maxDrawdown,
    bestTrade: trades.length ? Math.max(...trades.map((t) => t.netPnl)) : null,
    worstTrade: trades.length ? Math.min(...trades.map((t) => t.netPnl)) : null,
  };
}

/** Local calendar date (YYYY-MM-DD) of an ISO time in a time zone. */
export function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export interface DayResult {
  date: string;
  pnl: number;
  trades: number;
}

/** Net P&L per day, by the day each trade closed, in the given time zone. */
export function dailyResults(trades: Trade[], timeZone: string): DayResult[] {
  const map = new Map<string, DayResult>();
  for (const t of trades) {
    if (!t.closedAt) continue;
    const date = localDate(t.closedAt, timeZone);
    const d = map.get(date) ?? { date, pnl: 0, trades: 0 };
    d.pnl += t.netPnl;
    d.trades += 1;
    map.set(date, d);
  }
  return [...map.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Cumulative net P&L after each closed trade. */
export function equityCurve(trades: Trade[]): { time: string; equity: number }[] {
  let eq = 0;
  return trades
    .filter((t) => t.closedAt)
    .sort((a, b) => (a.closedAt! < b.closedAt! ? -1 : 1))
    .map((t) => ({ time: t.closedAt!, equity: (eq += t.netPnl) }));
}
