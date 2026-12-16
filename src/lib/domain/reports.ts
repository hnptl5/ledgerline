/*
 * Report breakdowns: closed trades grouped by one dimension (symbol, side,
 * hour, weekday, hold time, tag, days to expiry), with the same money maths
 * as the dashboard (net = gross − fees + funding).
 */
import { formatInZone } from "./time.ts";
import { localDate } from "./stats.ts";
import type { Trade } from "./types.ts";

export interface ReportRow {
  key: string;
  label: string;
  trades: number;
  wins: number;
  losses: number;
  winRate: number | null; // 0..1
  gross: number;
  fees: number;
  funding: number;
  net: number;
  avg: number; // net per trade
}

type Group = { key: string; label: string };
const round = (n: number) => Math.round(n * 100) / 100;

/** Groups closed trades; a trade may fall in several groups (tags). Rows come back in `order`. */
export function rollup<T extends Trade>(trades: T[], groupsOf: (t: T) => Group | Group[], order: "key" | "trades" = "trades"): ReportRow[] {
  const rows = new Map<string, ReportRow>();
  for (const t of trades) {
    if (!t.closedAt) continue;
    const gs = groupsOf(t);
    for (const g of Array.isArray(gs) ? gs : [gs]) {
      const r = rows.get(g.key) ?? { key: g.key, label: g.label, trades: 0, wins: 0, losses: 0, winRate: null, gross: 0, fees: 0, funding: 0, net: 0, avg: 0 };
      r.trades++;
      if (t.netPnl > 0) r.wins++;
      else if (t.netPnl < 0) r.losses++;
      r.gross += t.grossPnl;
      r.fees += t.fees;
      r.funding += t.funding;
      r.net += t.netPnl;
      rows.set(g.key, r);
    }
  }
  const out = [...rows.values()].map((r) => ({
    ...r,
    gross: round(r.gross),
    fees: round(r.fees),
    funding: round(r.funding),
    net: round(r.net),
    winRate: r.trades ? r.wins / r.trades : null,
    avg: r.trades ? round(r.net / r.trades) : 0,
  }));
  return order === "key"
    ? out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    : out.sort((a, b) => b.trades - a.trades || a.net - b.net);
}

export const bySymbol = (ts: Trade[]) => rollup(ts, (t) => {
  const s = t.option?.underlying ?? t.symbol;
  return { key: s, label: s };
});

export const bySide = (ts: Trade[]) => rollup(ts, (t) => ({ key: t.side, label: t.side === "long" ? "Long" : "Short" }), "key");

/** Hour the trade was opened, in `zone`. */
export function byHour(ts: Trade[], zone: string) {
  return rollup(ts, (t) => {
    const h = Number(formatInZone(t.openedAt, zone, { hour: "2-digit", hourCycle: "h23" }));
    const hh = String(h).padStart(2, "0");
    return { key: hh, label: `${hh}:00–${String((h + 1) % 24).padStart(2, "0")}:00` };
  }, "key");
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Weekday the trade was opened, in `zone`, Monday first. */
export function byWeekday(ts: Trade[], zone: string) {
  return rollup(ts, (t) => {
    const i = WEEKDAYS.indexOf(formatInZone(t.openedAt, zone, { weekday: "short" }));
    return { key: String(i), label: WEEKDAY_NAMES[i] ?? "?" };
  }, "key");
}

export const HOLD_BUCKETS: { max: number; label: string }[] = [
  { max: 60, label: "Under 1 min" },
  { max: 5 * 60, label: "1–5 min" },
  { max: 15 * 60, label: "5–15 min" },
  { max: 60 * 60, label: "15–60 min" },
  { max: 4 * 3600, label: "1–4 hours" },
  { max: 24 * 3600, label: "4–24 hours" },
  { max: Infinity, label: "Over a day" },
];

export function byHold(ts: Trade[]) {
  return rollup(ts, (t) => {
    const s = (Date.parse(t.closedAt!) - Date.parse(t.openedAt)) / 1000;
    const i = HOLD_BUCKETS.findIndex((b) => s < b.max);
    return { key: String(i), label: HOLD_BUCKETS[i].label };
  }, "key");
}

export function byTag<T extends Trade & { journal: { tags: string[] } }>(ts: T[]) {
  return rollup(ts, (t) => (t.journal.tags.length ? t.journal.tags.map((g) => ({ key: g, label: g })) : { key: "￿", label: "No tag" }));
}

const DTE_BUCKETS: { max: number; label: string }[] = [
  { max: 0, label: "0 DTE (expiry day)" },
  { max: 1, label: "1 day" },
  { max: 7, label: "2–7 days" },
  { max: 30, label: "8–30 days" },
  { max: Infinity, label: "Over 30 days" },
];

/** Options only: days from the open date (in `zone`) to expiry. */
export function byDte(ts: Trade[], zone: string) {
  return rollup(ts.filter((t) => t.option), (t) => {
    const opened = localDate(t.openedAt, zone);
    const d = Math.round((Date.parse(`${t.option!.expiry}T00:00:00Z`) - Date.parse(`${opened}T00:00:00Z`)) / 86_400_000);
    const i = DTE_BUCKETS.findIndex((b) => Math.max(0, d) <= b.max);
    return { key: String(i), label: DTE_BUCKETS[i].label };
  }, "key");
}

type WithPlaybook = Trade & { journal: { playbookId?: string; playbookChecks: string[] } };

/** By playbook; trades with none go to a last "No playbook" row. `names` maps id → name. */
export function byPlaybook<T extends WithPlaybook>(ts: T[], names: Map<string, string>) {
  const rows = rollup(ts, (t) => {
    const id = t.journal.playbookId;
    return id ? { key: id, label: names.get(id) ?? "Removed playbook" } : { key: "￿", label: "No playbook" };
  });
  return [...rows.filter((r) => r.key !== "￿"), ...rows.filter((r) => r.key === "￿")];
}

export const ADHERENCE = ["Every criterion met", "Some criteria missed", "Not checked"] as const;

/** Within one playbook: did the trade meet all of its criteria? */
export function byAdherence<T extends WithPlaybook>(ts: T[], criteria: { id: string }[]) {
  const ids = criteria.map((c) => c.id);
  return rollup(ts, (t) => {
    const met = t.journal.playbookChecks.filter((id) => ids.includes(id)).length;
    const i = met === 0 ? 2 : met === ids.length ? 0 : 1;
    return { key: String(i), label: ADHERENCE[i] };
  }, "key");
}

/** What each mistake cost; a trade with two mistakes counts in both. Clean trades last. */
export function byMistake<T extends Trade & { journal: { mistakes: string[] } }>(ts: T[]) {
  const rows = rollup(ts, (t) => (t.journal.mistakes.length ? t.journal.mistakes.map((m) => ({ key: m, label: m })) : { key: "￿", label: "No mistakes logged" }));
  return [...rows.filter((r) => r.key !== "￿").sort((a, b) => a.net - b.net), ...rows.filter((r) => r.key === "￿")];
}

/* R-multiples ------------------------------------------------------------ */

type WithStop = Trade & { journal: { plannedStop?: number } };

/**
 * Net P&L as a multiple of the money planned at risk (entry to planned stop,
 * on the largest size held). Undefined without a stop or while open.
 */
export function rMultiple(t: WithStop): number | undefined {
  const stop = t.journal.plannedStop;
  if (!t.closedAt || stop == null) return undefined;
  const risk = Math.abs(t.avgEntry - stop) * t.maxQty * (t.multiplier || 1);
  return risk > 0 ? t.netPnl / risk : undefined;
}

/** Where a trade ended, in R. A loss of exactly 1R (stopped where planned) counts as "up to 1R". */
export const R_BUCKETS: { label: string; test: (r: number) => boolean }[] = [
  { label: "Lost 2R or more", test: (r) => r <= -2 },
  { label: "Lost over 1R", test: (r) => r > -2 && r < -1.0001 },
  { label: "Lost up to 1R", test: (r) => r >= -1.0001 && r < 0 },
  { label: "Made under 1R", test: (r) => r >= 0 && r < 1 },
  { label: "Made 1R to 2R", test: (r) => r >= 1 && r < 2 },
  { label: "Made 2R or more", test: (r) => r >= 2 },
];

export interface RSummary {
  closed: number;
  withStop: number;
  totalR: number;
  avgR: number | null;
  avgWinR: number | null;
  avgLossR: number | null;
  /** Losers that lost more than they planned to (below −1R). */
  pastStop: number;
}

export function rSummary(ts: WithStop[]): RSummary {
  const closed = ts.filter((t) => t.closedAt);
  const rs = closed.map(rMultiple).filter((r): r is number => r !== undefined);
  const wins = rs.filter((r) => r > 0), losses = rs.filter((r) => r < 0);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  return {
    closed: closed.length,
    withStop: rs.length,
    totalR: rs.reduce((s, r) => s + r, 0),
    avgR: avg(rs),
    avgWinR: avg(wins),
    avgLossR: avg(losses),
    pastStop: rs.filter((r) => r < -1.0001).length,
  };
}

/** Trades with a planned stop, grouped by the R they ended at. */
export function byR(ts: WithStop[]) {
  return rollup(
    ts.filter((t) => rMultiple(t) !== undefined),
    (t) => {
      const i = R_BUCKETS.findIndex((b) => b.test(rMultiple(t)!));
      return { key: String(i), label: R_BUCKETS[i].label };
    },
    "key",
  );
}

/* Streaks ---------------------------------------------------------------- */

export interface Streaks {
  longestWin: number;
  longestLoss: number;
  /** The run you're in now, by trade. */
  current: { kind: "win" | "loss" | "none"; length: number };
  longestGreenDays: number;
  longestRedDays: number;
  /** The trade right after a loss vs after a win (same day or not). */
  afterLoss: { trades: number; winRate: number | null; avgNet: number | null };
  afterWin: { trades: number; winRate: number | null; avgNet: number | null };
}

function runs(results: number[]) {
  let longestWin = 0, longestLoss = 0, run = 0, kind: "win" | "loss" | "none" = "none";
  for (const n of results) {
    const k = n > 0 ? "win" : n < 0 ? "loss" : "none";
    if (k === "none") {
      run = 0;
      kind = "none";
      continue;
    }
    run = k === kind ? run + 1 : 1;
    kind = k;
    if (k === "win") longestWin = Math.max(longestWin, run);
    else longestLoss = Math.max(longestLoss, run);
  }
  return { longestWin, longestLoss, current: { kind, length: kind === "none" ? 0 : run } };
}

/** Breakeven trades (and flat days) end a streak. */
export function streaks(ts: Trade[], zone: string): Streaks {
  const closed = ts.filter((t) => t.closedAt).sort((a, b) => (a.closedAt! < b.closedAt! ? -1 : a.closedAt! > b.closedAt! ? 1 : 0));
  const byTrade = runs(closed.map((t) => t.netPnl));
  const days = new Map<string, number>();
  for (const t of closed) {
    const d = localDate(t.closedAt!, zone);
    days.set(d, (days.get(d) ?? 0) + t.netPnl);
  }
  const byDay = runs([...days.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, n]) => Math.round(n * 100) / 100));
  const after = (pred: (n: number) => boolean) => {
    const next = closed.slice(1).filter((_, i) => pred(closed[i].netPnl));
    return {
      trades: next.length,
      winRate: next.length ? next.filter((t) => t.netPnl > 0).length / next.length : null,
      avgNet: next.length ? next.reduce((s, t) => s + t.netPnl, 0) / next.length : null,
    };
  };
  return {
    longestWin: byTrade.longestWin,
    longestLoss: byTrade.longestLoss,
    current: byTrade.current,
    longestGreenDays: byDay.longestWin,
    longestRedDays: byDay.longestLoss,
    afterLoss: after((n) => n < 0),
    afterWin: after((n) => n > 0),
  };
}
