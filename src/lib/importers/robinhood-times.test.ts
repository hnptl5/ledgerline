import { test } from "node:test";
import assert from "node:assert/strict";
import { matchTimes } from "./robinhood-times.ts";

const f = (id: string, symbol: string, side: "buy" | "sell", qty: number, price: number, time = "2026-03-02T14:30:00.000Z") => ({ id, symbol, side, qty, price, time });
const e = (symbol: string, side: "buy" | "sell", qty: number, price: number, time: string) => ({ symbol, side, qty, price, time });

test("matches on symbol, side, quantity and New York date; closest price wins", () => {
  const fills = [f("a", "X 2026-04-17 7 C", "sell", 1, 1.7), f("b", "X 2026-04-17 7 C", "sell", 1, 1.54), f("c", "WIDG", "buy", 0.5, 20)];
  const execs = [
    e("X 2026-04-17 7 C", "sell", 1, 1.54, "2026-03-02T14:36:04.000Z"),
    e("X 2026-04-17 7 C", "sell", 1, 1.7, "2026-03-02T14:44:58.000Z"),
    e("WIDG", "buy", 0.5, 20.01, "2026-03-02T09:42:29.000Z"), // 4:42 am New York, same date
    e("NEW", "buy", 1, 5, "2026-03-03T15:00:00.000Z"),
  ];
  const r = matchTimes(fills, execs);
  assert.deepEqual(r.updates, [
    { id: "a", time: "2026-03-02T14:44:58.000Z" },
    { id: "b", time: "2026-03-02T14:36:04.000Z" },
    { id: "c", time: "2026-03-02T09:42:29.000Z" },
  ]);
  assert.deepEqual(r.unused.map((x) => x.symbol), ["NEW"]);
});

test("a different date, side or quantity doesn't match", () => {
  const r = matchTimes([f("a", "WIDG", "buy", 1, 20)], [e("WIDG", "buy", 1, 20, "2026-03-03T15:00:00.000Z"), e("WIDG", "sell", 1, 20, "2026-03-02T15:00:00.000Z"), e("WIDG", "buy", 2, 20, "2026-03-02T15:00:00.000Z")]);
  assert.equal(r.updates.length, 0);
  assert.equal(r.unmatched.length, 1);
});
