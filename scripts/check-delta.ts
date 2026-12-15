// Dev tool: parse a Delta trade history CSV in place and print counts and totals only.
// Usage: node scripts/check-delta.ts "<path to csv>"
import { readFileSync } from "node:fs";
import { parseDeltaCsv } from "../src/lib/importers/delta-csv.ts";
import { groupTrades } from "../src/lib/domain/grouping.ts";

const text = readFileSync(process.argv[2], "utf8");
const r = parseDeltaCsv(text, "acc");
const trades = groupTrades(r.fills.map((f, i) => ({ ...f, id: `f${i}` })));
const closed = trades.filter((t) => t.closedAt);
const sum = (k: "grossPnl" | "fees" | "netPnl") => trades.reduce((s, t) => s + t[k], 0);
const bySym = [...new Set(r.fills.map((f) => f.symbol))].map((s) => `${s}:${r.fills.filter((f) => f.symbol === s).length}`);
console.log({
  fills: r.fills.length, warnings: r.warnings, symbols: bySym,
  multipliers: [...new Set(r.fills.map((f) => `${f.symbol} ${f.multiplier}`))],
  feeTotalFromFills: Number(r.fills.reduce((s, f) => s + f.fee, 0).toFixed(4)),
  trades: trades.length, open: trades.length - closed.length,
  gross: Number(sum("grossPnl").toFixed(2)), fees: Number(sum("fees").toFixed(2)), net: Number(sum("netPnl").toFixed(2)),
  wins: closed.filter((t) => t.netPnl > 0).length,
});
