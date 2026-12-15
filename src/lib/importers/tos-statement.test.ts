import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseTosStatement, parseTradeDescription } from "./tos-statement.ts";
import { groupTrades } from "../domain/grouping.ts";
import type { CashEvent, Fill } from "../domain/types.ts";

const sample = readFileSync(new URL("./__fixtures__/tos-sample.csv", import.meta.url), "utf8");
const TZ = "Asia/Kolkata";

test("reads option and stock fills from Cash Balance with fees and refs", () => {
  const r = parseTosStatement(sample, "acc1", TZ);
  assert.equal(r.fills.length, 5);
  const first = r.fills[0];
  assert.equal(first.brokerFillId, "9000000001");
  assert.equal(first.symbol, "SPY 2026-11-03 700 C");
  assert.equal(first.side, "buy");
  assert.equal(first.qty, 2);
  assert.equal(first.price, 1.5);
  assert.equal(first.multiplier, 100);
  assert.equal(first.fee, 1.32);
  // 20:05:10 IST = 14:35:10 UTC = 9:35 ET
  assert.equal(first.time, "2026-11-03T14:35:10.000Z");
  const stock = r.fills[4];
  assert.equal(stock.instrument, "stock");
  assert.equal(stock.symbol, "AIPO");
  assert.equal(stock.fee, 0);
});

test("partial fills sharing one ref # get distinct ids", () => {
  const r = parseTosStatement(sample, "acc1", TZ);
  assert.equal(r.fills[1].brokerFillId, "9000000002");
  assert.equal(r.fills[2].brokerFillId, "9000000002#2");
  // Same file again gives the same ids, so re-imports dedupe.
  const again = parseTosStatement(sample, "acc1", TZ);
  assert.deepEqual(again.fills.map((f) => f.brokerFillId), r.fills.map((f) => f.brokerFillId));
});

test("matches Trade History for open/close and order type", () => {
  const r = parseTosStatement(sample, "acc1", TZ);
  assert.equal(r.fills[0].positionEffect, "open");
  assert.equal(r.fills[0].orderType, "MKT");
  assert.equal(r.fills[2].positionEffect, "close");
  assert.equal(r.fills[2].orderType, "STP");
  assert.deepEqual(r.warnings, []);
});

test("expiration rows become events and close the trade at zero", () => {
  const r = parseTosStatement(sample, "acc1", TZ);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].symbol, "AAPL 2026-11-05 250 P");
  // Dated at the 4 pm ET close on expiry day (21:00 UTC in November), not the removal time.
  assert.equal(r.events[0].time, "2026-11-05T21:00:00.000Z");
  const fills = r.fills.map((f, i) => ({ ...f, id: `f${i}` })) as Fill[];
  const events = r.events.map((e, i) => ({ ...e, id: `e${i}` })) as CashEvent[];
  const trades = groupTrades(fills, events);
  const aapl = trades.find((t) => t.symbol.startsWith("AAPL"))!;
  assert.ok(aapl.closedAt);
  assert.equal(aapl.closedByExpiry, true);
  assert.equal(aapl.grossPnl, -200);
  assert.equal(aapl.netPnl, -200.67);
});

test("scale-out stays one trade with correct P&L", () => {
  const r = parseTosStatement(sample, "acc1", TZ);
  const fills = r.fills.map((f, i) => ({ ...f, id: `f${i}` })) as Fill[];
  const trades = groupTrades(fills);
  const spy = trades.filter((t) => t.symbol.startsWith("SPY"));
  assert.equal(spy.length, 1);
  assert.equal(spy[0].grossPnl, 0); // +180 + 120 - 300
  assert.equal(spy[0].fees, 2.66);
  assert.equal(spy[0].netPnl, -2.66);
  assert.equal(spy[0].avgEntry, 1.5);
  assert.equal(spy[0].avgExit, 1.5);
  assert.equal(spy[0].maxQty, 2);
  const aipo = trades.find((t) => t.symbol === "AIPO")!;
  assert.equal(aipo.closedAt, undefined);
});

test("rejects a file that isn't a statement", () => {
  const r = parseTosStatement("Time,Contract,Side\n1,2,3\n", "acc1", TZ);
  assert.equal(r.fills.length, 0);
  assert.match(r.warnings[0], /Cash Balance/);
});

test("description parser handles non-weekly options", () => {
  const p = parseTradeDescription("SOLD -1 NVDA 100 27 NOV 26 147 PUT @2.31 PHLX")!;
  assert.equal(p.symbol, "NVDA 2026-11-27 147 P");
  assert.equal(p.side, "sell");
});
