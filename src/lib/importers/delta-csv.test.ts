import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDeltaCsv, parseDeltaTime, looksLikeDeltaCsv } from "./delta-csv.ts";
import { groupTrades } from "../domain/grouping.ts";
import { classify, normaliseFillId } from "../brokers/delta/instrument.ts";

const sample = readFileSync(new URL("./__fixtures__/delta-sample.csv", import.meta.url), "utf8");

test("time with IST offset and microseconds → UTC", () => {
  assert.equal(parseDeltaTime("2026-12-15 19:51:43.959219+05:30 IST Asia/Kolkata"), "2026-12-15T14:21:43.959Z");
});

test("parses fills: INR price, contract size from Value/Qty, fee minus rebate", () => {
  assert.ok(looksLikeDeltaCsv(sample));
  const r = parseDeltaCsv(sample, "acc1");
  assert.deepEqual(r.warnings, []);
  assert.equal(r.fills.length, 4);
  const sell = r.fills[0];
  assert.equal(sell.symbol, "BTCUSD");
  assert.equal(sell.instrument, "perpetual");
  assert.equal(sell.multiplier, 0.001);
  assert.equal(sell.price, 3900000);
  assert.equal(sell.fee, 23.01);
  assert.equal(r.fills[2].fee, -0.5, "maker rebate lowers the fee");
});

test("groups into trades with INR P&L", () => {
  const r = parseDeltaCsv(sample, "acc1");
  const trades = groupTrades(r.fills.map((f, i) => ({ ...f, id: `f${i}` })));
  const btc = trades.find((t) => t.symbol === "BTCUSD")!;
  assert.equal(btc.side, "long");
  assert.equal(btc.grossPnl, 200); // (3,900,000 − 3,880,000) × 10 × 0.001
  assert.equal(Number(btc.fees.toFixed(3)), 45.902);
  const gold = trades.find((t) => t.symbol === "XAUTUSD")!;
  assert.equal(gold.side, "short");
  assert.equal(gold.grossPnl, 5); // (350,000 − 349,000) × 5 × 0.001
});

test("symbols and ids", () => {
  assert.equal(classify("BTCUSD_27Mar26").instrument, "future");
  assert.deepEqual(classify("C-BTC-90000-310126").option, { underlying: "BTC", strike: 90000, expiry: "2026-01-31", right: "call" });
  assert.equal(normaliseFillId("AA00-11"), "aa0011");
});

test("rejects a non-Delta file", () => {
  assert.match(parseDeltaCsv("a,b\n1,2", "acc1").warnings[0], /doesn't look like a Delta/);
});
