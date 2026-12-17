import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, liveR, plannedR, planState, priceForPnl, runningPnl } from "./live.ts";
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


test("planState: money stop and target", () => {
  assert.equal(planState(-50, 50, 150), "past-stop");
  assert.equal(planState(-60, 50, 150), "past-stop");
  assert.equal(planState(30.52, 50, 150), null);
  assert.equal(planState(150, 50, 150), "at-target");
  assert.equal(planState(10, undefined, undefined), null);
  assert.equal(planState(null, 50, 150), null);
});

test("plannedR, liveR and priceForPnl", () => {
  assert.equal(plannedR(50, 150), 3);
  assert.equal(plannedR(30, 60), 2);
  assert.equal(plannedR(undefined, 60), null);
  assert.equal(liveR(30.52, 50), 0.61);
  assert.equal(liveR(-3.48, 30), -0.12);
  assert.equal(liveR(10, undefined), null);
  assert.equal(priceForPnl("long", 100, 10, 1, -50), 95);
  assert.equal(priceForPnl("short", 100, 10, 1, 150), 85);
  assert.equal(priceForPnl("long", 10, 1, 1, -50), undefined);
});
