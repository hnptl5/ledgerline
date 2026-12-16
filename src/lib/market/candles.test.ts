import { test } from "node:test";
import assert from "node:assert/strict";
import { barIndex, chartWindow, toCandles } from "./candles.ts";

const T = Date.parse("2026-12-10T10:00:00Z");

test("window: short trade gets 1-minute bars with context, never past now", () => {
  const w = chartWindow(T, T + 20 * 60_000, T + 24 * 3600_000);
  assert.equal(w.resolution, "1m");
  assert.equal(w.start, T / 1000 - 30 * 60);
  assert.equal(w.end, T / 1000 + 20 * 60 + 30 * 60);
  const open = chartWindow(T, undefined, T + 5 * 60_000);
  assert.equal(open.end, T / 1000 + 5 * 60, "open trade stops at now");
});

test("window: longer trades pick bigger bars", () => {
  assert.equal(chartWindow(T, T + 6 * 3600_000, T + 9e9).resolution, "5m");
  assert.equal(chartWindow(T, T + 5 * 86400_000, T + 9e9).resolution, "2h");
  assert.equal(chartWindow(T, T + 400 * 86400_000, T + 9e10).resolution, "1d");
});

test("candles: sorted oldest first, converted, bad rows dropped", () => {
  const c = toCandles(
    [
      { time: 200, open: 2, high: 3, low: 1, close: 2.5, volume: 9 },
      { time: 100, open: 1, high: 2, low: 0.5, close: 2 },
      { time: 300, open: Number.NaN, high: 1, low: 1, close: 1 },
    ],
    85,
  );
  assert.deepEqual(c.map((x) => x.t), [100_000, 200_000]);
  assert.deepEqual([c[1].o, c[1].h, c[1].l, c[1].c, c[1].v], [170, 255, 85, 212.5, 9]);
  assert.equal(c[0].v, 0);
});

test("bar index finds the bar a fill happened in", () => {
  const c = toCandles([0, 60, 120].map((s) => ({ time: s, open: 1, high: 1, low: 1, close: 1 })), 1);
  assert.equal(barIndex(c, 0, 60), 0);
  assert.equal(barIndex(c, 119_999, 60), 1);
  assert.equal(barIndex(c, 120_000, 60), 2);
  assert.equal(barIndex(c, 180_000, 60), -1);
  assert.equal(barIndex(c, -1, 60), -1);
});
