import { test } from "node:test";
import assert from "node:assert/strict";
import { capitalUsed, ownCapital, returnOnCapital } from "./capital.ts";

test("capital: stock cost, option premium, futures full value", () => {
  assert.equal(capitalUsed({ maxQty: 36.039152, avgEntry: 27.7476, multiplier: 1 }), 1000);
  assert.equal(capitalUsed({ maxQty: 3, avgEntry: 1.36, multiplier: 100 }), 408);
  assert.equal(capitalUsed({ maxQty: 10, avgEntry: 85000, multiplier: 0.001 }), 850); // 10 contracts of 0.001 BTC
  assert.ok(Math.abs(returnOnCapital({ maxQty: 3, avgEntry: 1.36, multiplier: 100, netPnl: 40.8, closedAt: "x" })! - 0.1) < 1e-12);
  assert.equal(returnOnCapital({ maxQty: 3, avgEntry: 1.36, multiplier: 100, netPnl: 40.8 }), null);
  // Leveraged future: own capital is the margin, and return is on that.
  const fut = { maxQty: 20, avgEntry: 306000, multiplier: 0.01, margin: 2448, netPnl: 244.8, closedAt: "x" };
  assert.equal(capitalUsed(fut), 61200);
  assert.equal(ownCapital(fut), 2448);
  assert.ok(Math.abs(returnOnCapital(fut)! - 0.1) < 1e-12);
});
