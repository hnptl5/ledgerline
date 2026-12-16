/*
 * Goals and risk limits, checked one trading day at a time.
 * A day's P&L is trades closed that day (as on the calendar); its trade count
 * is trades opened that day, so a position still open counts toward the limit.
 */
import { localDate } from "./stats.ts";
import type { Trade } from "./types.ts";

export interface Goals {
  dailyMaxLoss?: number;
  maxLossPerTrade?: number;
  maxTradesPerDay?: number;
  dailyProfitGoal?: number;
  monthlyGoal?: number;
}

export type Status = "ok" | "near" | "broken" | "reached";

export interface Check {
  kind: "dailyMaxLoss" | "maxLossPerTrade" | "maxTradesPerDay" | "dailyProfitGoal";
  label: string;
  limit: number;
  /** Comparable to `limit`: loss so far, trades taken, worst single loss, or profit so far. */
  value: number;
  status: Status;
}

export interface DayCheck {
  day: string;
  net: number;
  trades: number;
  checks: Check[];
  /** A risk limit (not the profit goal) was broken. */
  broken: boolean;
}

const NEAR = 0.8;
const round = (n: number) => Math.round(n * 100) / 100;

export function hasAny(g: Goals): boolean {
  return Object.values(g).some((v) => v != null);
}

/** Checks one day. `trades` may be all trades; only that day's are used. */
export function checkDay(all: Trade[], day: string, zone: string, g: Goals): DayCheck {
  const closed = all.filter((t) => t.closedAt && localDate(t.closedAt, zone) === day);
  const opened = all.filter((t) => localDate(t.openedAt, zone) === day).length;
  const net = round(closed.reduce((s, t) => s + t.netPnl, 0));
  const checks: Check[] = [];

  if (g.dailyMaxLoss) {
    const loss = Math.max(0, -net);
    checks.push({
      kind: "dailyMaxLoss",
      label: "Daily max loss",
      limit: g.dailyMaxLoss,
      value: loss,
      status: loss >= g.dailyMaxLoss ? "broken" : loss >= g.dailyMaxLoss * NEAR ? "near" : "ok",
    });
  }
  if (g.maxLossPerTrade) {
    const worst = Math.max(0, ...closed.map((t) => -t.netPnl));
    checks.push({
      kind: "maxLossPerTrade",
      label: "Max loss per trade",
      limit: g.maxLossPerTrade,
      value: round(worst),
      status: worst > g.maxLossPerTrade ? "broken" : worst >= g.maxLossPerTrade * NEAR ? "near" : "ok",
    });
  }
  if (g.maxTradesPerDay) {
    checks.push({
      kind: "maxTradesPerDay",
      label: "Max trades a day",
      limit: g.maxTradesPerDay,
      value: opened,
      status: opened > g.maxTradesPerDay ? "broken" : opened === g.maxTradesPerDay ? "near" : "ok",
    });
  }
  if (g.dailyProfitGoal) {
    checks.push({
      kind: "dailyProfitGoal",
      label: "Daily profit goal",
      limit: g.dailyProfitGoal,
      value: Math.max(0, net),
      status: net >= g.dailyProfitGoal ? "reached" : "ok",
    });
  }
  return { day, net, trades: opened, checks, broken: checks.some((c) => c.status === "broken") };
}

export interface GoalHistory {
  days: DayCheck[]; // newest first, trading days only
  brokenDays: number;
  /** Times each limit was broken. */
  brokenBy: Partial<Record<Check["kind"], number>>;
  netKept: number; // P&L on days every limit held
  netBroken: number; // P&L on days a limit broke
  goalDays: number; // days the profit goal was reached
  /** Trading days in a row, up to the latest, with no limit broken. */
  streak: number;
}

/** Every day with a trade opened or closed, checked against `g`. */
export function goalHistory(all: Trade[], zone: string, g: Goals): GoalHistory {
  const dayset = new Set<string>();
  for (const t of all) {
    dayset.add(localDate(t.openedAt, zone));
    if (t.closedAt) dayset.add(localDate(t.closedAt, zone));
  }
  const days = [...dayset].sort().reverse().map((d) => checkDay(all, d, zone, g));
  const brokenBy: GoalHistory["brokenBy"] = {};
  for (const d of days) for (const c of d.checks) if (c.status === "broken") brokenBy[c.kind] = (brokenBy[c.kind] ?? 0) + 1;
  let streak = 0;
  for (const d of days) {
    if (d.broken) break;
    streak++;
  }
  return {
    days,
    brokenDays: days.filter((d) => d.broken).length,
    brokenBy,
    netKept: round(days.filter((d) => !d.broken).reduce((s, d) => s + d.net, 0)),
    netBroken: round(days.filter((d) => d.broken).reduce((s, d) => s + d.net, 0)),
    goalDays: days.filter((d) => d.checks.some((c) => c.status === "reached")).length,
    streak,
  };
}
