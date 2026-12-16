import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { looksLikeRobinhoodCsv, parseRobinhoodCsv, parseRobinhoodOption } from "./robinhood-csv.ts";
import { groupTrades } from "../domain/grouping.ts";

// Made-up rows in Robinhood's layout; no real account data.
const sample = readFileSync(new URL("./__fixtures__/robinhood-sample.csv", import.meta.url), "utf8");
const parse = () => parseRobinhoodCsv(sample, "acc1");

test("recognises the report and reads options", () => {
  assert.ok(looksLikeRobinhoodCsv(sample));
  assert.deepEqual(parseRobinhoodOption("CIFR 1/15/2027 Call $7.00"), { underlying: "CIFR", expiry: "2027-01-15", strike: 7, right: "call" });
  assert.deepEqual(parseRobinhoodOption("Option Expiration for SPY 3/5/2026 Put $1,050.50"), { underlying: "SPY", expiry: "2026-03-05", strike: 1050.5, right: "put" });
});

test("oldest first, same-day order kept, dates in New York time", () => {
  const { fills } = parse();
  assert.deepEqual(fills.map((f) => f.symbol), ["FRAC", "WIDG", "WIDG", "WIDG", "ZZZ", "ACME 2026-03-20 50 P"]);
  assert.equal(fills[0].time, "2026-03-02T14:30:00.000Z"); // 9:30 am EST
  assert.equal(fills[1].time, "2026-03-02T14:30:01.000Z");
  assert.ok(fills[1].qty === 2 && fills[2].qty === 0.5);
});

test("fees from the cents gap; price from the amount when it was rounded", () => {
  const { fills } = parse();
  const sell = fills.find((f) => f.symbol === "WIDG" && f.side === "sell")!;
  assert.equal(sell.fee, 0.01);
  assert.equal(sell.price, 21);
  const frac = fills.find((f) => f.symbol === "FRAC")!;
  assert.equal(frac.fee, 0);
  assert.equal(Number((frac.price * frac.qty).toFixed(2)), 100);
  const put = fills.find((f) => f.instrument === "option")!;
  assert.equal(put.multiplier, 100);
  assert.equal(put.fee, 0.04);
  assert.equal(put.positionEffect, "open");
});

test("expiry closes the option at zero; P&L adds up", () => {
  const { fills, events } = parse();
  assert.equal(events.length, 1);
  const trades = groupTrades(fills.map((f, i) => ({ ...f, id: `f${i}` })), events.map((e, i) => ({ ...e, id: `e${i}` })));
  const put = trades.find((t) => t.instrument === "option")!;
  assert.ok(put.closedAt && put.closedByExpiry);
  assert.equal(put.grossPnl, -200);
  const widg = trades.find((t) => t.symbol === "WIDG")!;
  assert.equal(widg.grossPnl, 2.5); // 2.5 × (21 − 20)
});

test("warns about missing times, earlier buys and non-trade rows", () => {
  const { warnings } = parse();
  assert.ok(warnings.some((w) => /no times/.test(w)));
  assert.ok(warnings.some((w) => /1 sell \(ZZZ\)/.test(w)));
  assert.ok(warnings.some((w) => /2 rows that aren't trades/.test(w)));
});

test("same rows twice get the same ids, so re-imports add nothing", () => {
  assert.deepEqual(parse().fills.map((f) => f.brokerFillId), parse().fills.map((f) => f.brokerFillId));
  assert.match(parseRobinhoodCsv("a,b\n1,2", "acc1").warnings[0], /doesn't look like a Robinhood/);
});
