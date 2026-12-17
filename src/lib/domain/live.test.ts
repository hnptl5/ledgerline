import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, liveR, plannedR, planState, runningPnl } from "./live.ts";
import { groupTrades } from "./grouping.ts";
import { spreadLabels, withLivePrice } from "../market/candles.ts";
import type { Fill } from "./types.ts";

const fill = (id: string, time: string, side: "buy" | "sell", qty: number, price: number, multiplier = 1): Fill =>
  ({ id, accountId: "a", symbol: "BTCUSD", instrument: "perpetual", side, qty, price, fee: 1, time, multiplier }) as Fill;

test("open trade carries what's still held and the cash so far", () => {
  const [t] = groupTrades([fill("1", "2026-12-01T10:00:00Z", "buy", 10, 100), fill("2", "2026-12-01T10:05:00Z", "sell", 4, 120)]);
  assert.equal(t.closedAt, undefined);
  assert.equal(t.openQty, 6);
  assert.equal(t.openCash, -1000 + 480);
  // 80 already taken on the 4 sold, plus 6 × (110 − 100) still held.
  assert.equal(runningPnl(t, 110), 140);
});

test("short running P&L gains as price falls; multiplier applies", () => {
  const [t] = groupTrades([fill("1", "2026-12-01T10:00:00Z", "sell", 5, 2000, 0.01)]);
  assert.equal(t.side, "short");
  assert.equal(runningPnl(t, 1900), 5); // 5 × 0.01 × 100
  assert.equal(runningPnl(t, 2100), -5);
});

test("closed trades and bad prices give no running P&L", () => {
  const [t] = groupTrades([fill("1", "2026-12-01T10:00:00Z", "buy", 1, 100), fill("2", "2026-12-01T10:01:00Z", "sell", 1, 101)]);
  assert.equal(t.openQty, undefined);
  assert.equal(runningPnl(t, 120), null);
  assert.equal(runningPnl({ side: "long", openQty: 1, openCash: -100, multiplier: 1 }, NaN), null);
});

test("live price updates the last bar or starts the next", () => {
  const c = [{ t: 0, o: 10, h: 12, l: 9, c: 11, v: 5 }];
  assert.deepEqual(withLivePrice(c, 13, 60, 30_000).at(-1), { t: 0, o: 10, h: 13, l: 9, c: 13, v: 5 });
  const next = withLivePrice(c, 8, 60, 125_000);
  assert.equal(next.length, 2);
  assert.deepEqual(next[1], { t: 120_000, o: 11, h: 11, l: 8, c: 8, v: 0 });
  assert.equal(withLivePrice(c, undefined, 60, 1), c);
});

test("labels are kept apart, in order", () => {
  assert.deepEqual(spreadLabels([100, 105, 300]), [100, 114, 300]);
  assert.deepEqual(spreadLabels([50, 40, 45]), [68, 40, 54]);
});

test("ago reads naturally", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  assert.equal(ago("2026-12-16T11:59:30Z", now), "just now");
  assert.equal(ago("2026-12-16T11:56:00Z", now), "4 min ago");
  assert.equal(ago("2026-12-16T09:00:00Z", now), "3 h ago");
  assert.equal(ago("2026-12-15T11:00:00Z", now), "1 day ago");
});


test("planState: long and short against stop and target", () => {
  assert.equal(planState("long", 95, 96, 110), "past-stop");
  assert.equal(planState("long", 110, 96, 110), "at-target");
  assert.equal(planState("long", 100, 96, 110), null);
  assert.equal(planState("short", 101, 100.5, 90), "past-stop");
  assert.equal(planState("short", 89, 100.5, 90), "at-target");
  assert.equal(planState("long", 100, undefined, undefined), null);
  assert.equal(planState("long", undefined, 96, 110), null);
});

test("plannedR and liveR", () => {
  assert.equal(plannedR("long", 100, 95, 110), 2);
  assert.equal(plannedR("short", 100, 105, 85), 3);
  assert.equal(plannedR("long", 100, 105, 110), null);
  assert.equal(plannedR("long", 100, 95, undefined), null);
  assert.equal(liveR("long", 100, 95, 10, 1, 25), 0.5);
  assert.equal(liveR("short", 100, 105, 2, 1, -10), -1);
  assert.equal(liveR("long", 100, undefined, 10, 1, 25), null);
});
