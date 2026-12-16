import { test } from "node:test";
import assert from "node:assert/strict";
import { executionsToFills } from "./executions.ts";
import { groupTrades } from "../../domain/grouping.ts";

// Made-up executions; no real account data.
const opt = { underlying: "XYZ", expiry: "2026-04-17", strike: 7, right: "call" as const };
const execs = [
  { id: "e1", symbol: "WIDG", side: "buy" as const, qty: 2.5, price: 20, fee: 0, time: "2026-03-02T14:41:23.624Z" },
  { id: "e2", symbol: "WIDG", side: "sell" as const, qty: 2.5, price: 21, fee: 0.02, time: "2026-03-03T15:00:00.000Z" },
  { id: "e3", symbol: "XYZ 2026-04-17 7 C", side: "buy" as const, qty: 3, price: 1.36, fee: 0, time: "2026-03-02T20:33:28.767Z", option: opt, positionEffect: "open" as const },
  { id: "e4", symbol: "XYZ 2026-04-17 7 C", side: "sell" as const, qty: 3, price: 1.6, fee: 0, time: "2026-03-03T14:36:04.382Z", option: opt, positionEffect: "close" as const },
  { id: "", symbol: "BAD", side: "buy" as const, qty: 1, price: 1, fee: 0, time: "x" },
];

test("executions become fills with Robinhood ids, exact times and P&L", () => {
  const { fills, warnings } = executionsToFills(execs, "acc1");
  assert.equal(fills.length, 4);
  assert.equal(fills[0].brokerFillId, "rhx_e1");
  assert.equal(fills[0].time, "2026-03-02T14:41:23.624Z");
  assert.equal(fills[2].multiplier, 100);
  assert.equal(fills[0].source, "api");
  assert.match(warnings[0], /1 execution couldn't be read/);
  const trades = groupTrades(fills.map((f, i) => ({ ...f, id: `f${i}` })));
  assert.equal(trades.find((t) => t.symbol === "WIDG")!.netPnl, 2.48); // 2.5 × 1 − 0.02
  assert.equal(Number(trades.find((t) => t.instrument === "option")!.grossPnl.toFixed(2)), 72); // 3 × 0.24 × 100
});
