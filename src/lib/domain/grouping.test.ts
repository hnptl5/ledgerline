import { test } from "node:test";
import assert from "node:assert/strict";
import { groupTrades } from "./grouping.ts";
import { computeStats, dailyResults } from "./stats.ts";
import type { Fill } from "./types.ts";

let n = 0;
function fill(p: Partial<Fill> & Pick<Fill, "side" | "qty" | "price" | "time">): Fill {
  n++;
  return {
    id: `f${n}`,
    accountId: "a",
    brokerFillId: `b${n}`,
    symbol: "BTCUSD",
    instrument: "perpetual",
    multiplier: 0.001,
    fee: 0,
    source: "seed",
    ...p,
  };
}

test("short futures trade: sell then buy back lower is a profit", () => {
  const trades = groupTrades([
    fill({ side: "sell", qty: 20, price: 100000, time: "2026-12-15T14:00:00Z", fee: 10 }),
    fill({ side: "buy", qty: 20, price: 99000, time: "2026-12-15T14:05:00Z", fee: 0 }),
  ]);
  assert.equal(trades.length, 1);
  assert.equal(trades[0].side, "short");
  assert.equal(trades[0].grossPnl, 20); // 20 * 0.001 * 1000
  assert.equal(trades[0].netPnl, 10);
});

test("a fill that flips the position closes one trade and opens another", () => {
  const trades = groupTrades([
    fill({ side: "buy", qty: 2, price: 100, time: "2026-12-15T14:00:00Z", fee: 2 }),
    fill({ side: "sell", qty: 3, price: 110, time: "2026-12-15T14:05:00Z", fee: 3 }),
  ]);
  assert.equal(trades.length, 2);
  const closed = trades.find((t) => t.closedAt)!;
  const open = trades.find((t) => !t.closedAt)!;
  assert.equal(closed.side, "long");
  assert.equal(closed.fees, 4); // 2 + 2/3 of 3
  assert.equal(open.side, "short");
  assert.equal(open.maxQty, 1);
  assert.equal(open.fees, 1);
});

test("separate symbols never mix", () => {
  const trades = groupTrades([
    fill({ side: "buy", qty: 1, price: 1, time: "2026-12-15T14:00:00Z" }),
    fill({ side: "buy", qty: 1, price: 1, time: "2026-12-15T14:00:01Z", symbol: "XAUTUSD" }),
  ]);
  assert.equal(trades.length, 2);
  assert.ok(trades.every((t) => !t.closedAt));
});

test("trade ids are stable across regrouping", () => {
  const fills = [
    fill({ side: "buy", qty: 1, price: 1, time: "2026-12-15T14:00:00Z" }),
    fill({ side: "sell", qty: 1, price: 2, time: "2026-12-15T14:01:00Z" }),
  ];
  assert.equal(groupTrades(fills)[0].id, groupTrades([...fills].reverse())[0].id);
});

test("stats and daily results", () => {
  const trades = groupTrades([
    fill({ side: "buy", qty: 1000, price: 10, time: "2026-12-15T04:00:00Z" }),
    fill({ side: "sell", qty: 1000, price: 12, time: "2026-12-15T05:00:00Z" }), // +2
    fill({ side: "buy", qty: 1000, price: 10, time: "2026-12-15T20:00:00Z" }),
    fill({ side: "sell", qty: 1000, price: 9, time: "2026-12-15T20:30:00Z" }), // -1, next day in IST
  ]);
  const s = computeStats(trades);
  assert.equal(s.trades, 2);
  assert.equal(s.winRate, 0.5);
  assert.equal(s.profitFactor, 2);
  assert.equal(s.netPnl, 1);
  assert.equal(s.maxDrawdown, -1);
  const days = dailyResults(trades, "Asia/Kolkata");
  assert.deepEqual(days.map((d) => d.date), ["2026-12-15", "2026-12-16"]);
});
