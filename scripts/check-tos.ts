// Dev check: parse a real thinkorswim statement and print counts only (no trade details).
// Usage: node scripts/check-tos.ts "C:/path/to/statement.csv" [timeZone]
import { readFileSync } from "node:fs";
import { parseTosStatement } from "../src/lib/importers/tos-statement.ts";
import { groupTrades } from "../src/lib/domain/grouping.ts";
import { computeStats } from "../src/lib/domain/stats.ts";
import type { CashEvent, Fill } from "../src/lib/domain/types.ts";

const [path, tz = "Asia/Kolkata"] = process.argv.slice(2);
const r = parseTosStatement(readFileSync(path, "utf8"), "tos", tz);
const fills = r.fills.map((f, i) => ({ ...f, id: `f${i}` })) as Fill[];
const events = r.events.map((e, i) => ({ ...e, id: `e${i}` })) as CashEvent[];
const trades = groupTrades(fills, events);
const s = computeStats(trades);
console.log({
  period: r.period,
  fills: fills.length,
  withOpenClose: fills.filter((f) => f.positionEffect).length,
  expirations: events.length,
  warnings: r.warnings,
  trades: trades.length,
  stillOpen: trades.filter((t) => !t.closedAt).length,
  closedByExpiry: trades.filter((t) => t.closedByExpiry).length,
  grossPnl: s.grossPnl.toFixed(2),
  fees: s.fees.toFixed(2),
  netPnl: s.netPnl.toFixed(2),
  winRate: s.winRate?.toFixed(3),
});
