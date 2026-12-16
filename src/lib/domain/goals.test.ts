import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDay, goalHistory } from "./goals.ts";
import type { Trade } from "./types.ts";

let n = 0;
const t = (opened: string, closed: string | undefined, net: number): Trade =>
  ({ id: `t${++n}`, accountId: "a", symbol: "BTCUSD", instrument: "perpetual", side: "long", openedAt: opened, closedAt: closed, maxQty: 1, multiplier: 1, avgEntry: 1, grossPnl: net, fees: 0, funding: 0, netPnl: net, fillIds: [], closedByExpiry: false }) as Trade;

const Z = "UTC";
const trades = [
  t("2026-12-14T09:00:00Z", "2026-12-14T09:10:00Z", -300),
  t("2026-12-14T10:00:00Z", "2026-12-14T10:10:00Z", -250),
  t("2026-12-14T11:00:00Z", "2026-12-14T11:10:00Z", 100),
  t("2026-12-15T09:00:00Z", "2026-12-15T09:10:00Z", 600),
  t("2026-12-16T09:00:00Z", "2026-12-16T09:10:00Z", -50),
  t("2026-12-16T10:00:00Z", undefined, 0), // still open: counts as a trade taken
];
const g = { dailyMaxLoss: 400, maxLossPerTrade: 280, maxTradesPerDay: 2, dailyProfitGoal: 500 };

test("a bad day breaks the loss limits and the trade count", () => {
  const d = checkDay(trades, "2026-12-14", Z, g);
  assert.equal(d.net, -450);
  const s = Object.fromEntries(d.checks.map((c) => [c.kind, c.status]));
  assert.deepEqual(s, { dailyMaxLoss: "broken", maxLossPerTrade: "broken", maxTradesPerDay: "broken", dailyProfitGoal: "ok" });
  assert.equal(d.broken, true);
});

test("goal reached, near the trade limit, open trades count", () => {
  assert.equal(checkDay(trades, "2026-12-15", Z, g).checks.find((c) => c.kind === "dailyProfitGoal")!.status, "reached");
  const d16 = checkDay(trades, "2026-12-16", Z, g);
  assert.equal(d16.trades, 2);
  assert.equal(d16.checks.find((c) => c.kind === "maxTradesPerDay")!.status, "near");
  assert.equal(d16.broken, false);
});

test("near the daily loss at 80%", () => {
  const d = checkDay([t("2026-12-17T09:00:00Z", "2026-12-17T09:05:00Z", -330)], "2026-12-17", Z, { dailyMaxLoss: 400 });
  assert.equal(d.checks[0].status, "near");
});

test("history: broken days, P&L kept vs broken, streak", () => {
  const h = goalHistory(trades, Z, g);
  assert.deepEqual(h.days.map((d) => d.day), ["2026-12-16", "2026-12-15", "2026-12-14"]);
  assert.equal(h.brokenDays, 1);
  assert.deepEqual(h.brokenBy, { dailyMaxLoss: 1, maxLossPerTrade: 1, maxTradesPerDay: 1 });
  assert.equal(h.netKept, 550);
  assert.equal(h.netBroken, -450);
  assert.equal(h.goalDays, 1);
  assert.equal(h.streak, 2);
});

test("no goals set: nothing checked, nothing broken", () => {
  const d = checkDay(trades, "2026-12-14", Z, {});
  assert.deepEqual(d.checks, []);
  assert.equal(d.broken, false);
});
