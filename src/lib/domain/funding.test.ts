import { test } from "node:test";
import assert from "node:assert/strict";
import { attachFunding, groupTrades } from "./grouping.ts";
import type { CashEvent, Fill } from "./types.ts";

const fill = (id: string, side: "buy" | "sell", price: number, time: string, symbol = "BTCUSD"): Fill => ({
  id, accountId: "a", brokerFillId: id, time, symbol, instrument: "perpetual", side, qty: 10, price, multiplier: 0.001, fee: 0, source: "csv",
});
const fund = (id: string, amount: number, time: string, symbol?: string): CashEvent => ({
  id, accountId: "a", brokerEventId: id, time, kind: "funding", symbol, amount, description: "",
});

const fills = [
  fill("1", "buy", 100000, "2026-11-04T08:00:00Z"),
  fill("2", "sell", 101000, "2026-11-04T20:00:00Z"), // long BTC: gross +10
  fill("3", "sell", 2000, "2026-11-04T09:00:00Z", "XAUTUSD"),
  fill("4", "buy", 1990, "2026-11-04T10:00:00Z", "XAUTUSD"), // short gold, closed by 10:00
];

test("funding during a trade lowers or raises its net P&L", () => {
  const trades = groupTrades(fills);
  const loose = attachFunding(trades, [fund("f1", -1.5, "2026-11-04T16:00:00Z", "BTCUSD"), fund("f2", 0.4, "2026-11-04T12:00:00Z", "BTCUSD")]);
  const btc = trades.find((t) => t.symbol === "BTCUSD")!;
  assert.deepEqual(loose, []);
  assert.equal(btc.grossPnl, 10);
  assert.equal(btc.funding, -1.1);
  assert.equal(btc.netPnl, 8.9);
});

test("payments outside any trade are returned, not dropped", () => {
  const trades = groupTrades(fills);
  const loose = attachFunding(trades, [fund("f3", -2, "2026-11-05T00:00:00Z", "BTCUSD")]);
  assert.equal(loose.length, 1);
  assert.ok(trades.every((t) => t.funding === 0));
});

test("no symbol: goes to the only open trade, else unmatched", () => {
  const trades = groupTrades(fills);
  // 12:00: only BTC is open → BTC
  assert.deepEqual(attachFunding(trades, [fund("f4", -1, "2026-11-04T12:00:00Z")]), []);
  assert.equal(trades.find((t) => t.symbol === "BTCUSD")!.funding, -1);
  // 09:30: BTC and gold both open → ambiguous
  assert.equal(attachFunding(trades, [fund("f5", -1, "2026-11-04T09:30:00Z")]).length, 1);
});

test("funding counts on a trade that is still open", () => {
  const trades = groupTrades([fill("1", "buy", 100000, "2026-11-04T08:00:00Z")]);
  attachFunding(trades, [fund("f6", -0.75, "2026-11-04T16:00:00Z", "BTCUSD")]);
  assert.equal(trades[0].netPnl, -0.75);
});

test("a payment booked just after the close still belongs to that trade", () => {
  const trades = groupTrades(fills); // BTC closes 20:00:00
  assert.deepEqual(attachFunding(trades, [fund("g1", 2, "2026-11-04T20:00:00.055Z", "BTCUSD")]), []);
  assert.equal(trades.find((t) => t.symbol === "BTCUSD")!.funding, 2);
  // ten minutes later is too late
  assert.equal(attachFunding(groupTrades(fills), [fund("g2", 2, "2026-11-04T20:10:00Z", "BTCUSD")]).length, 1);
});
