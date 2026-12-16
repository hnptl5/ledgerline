import { test } from "node:test";
import assert from "node:assert/strict";
import { byDte, byHold, byHour, bySide, bySymbol, byTag, byWeekday } from "./reports.ts";
import type { Trade } from "./types.ts";

let n = 0;
function trade(p: Partial<Trade> & { openedAt: string; closedAt: string; netPnl: number }): Trade & { journal: { tags: string[] } } {
  return {
    id: `t${++n}`, accountId: "a", symbol: "BTCUSD", instrument: "perpetual", side: "long", maxQty: 1, multiplier: 1, avgEntry: 1,
    grossPnl: p.netPnl + 1, fees: 1, funding: 0, fillIds: [], closedByExpiry: false, ...p, journal: { tags: [] },
  } as Trade & { journal: { tags: string[] } };
}

// 2026-12-14 is a Monday. IST = UTC+5:30.
const ts = [
  trade({ openedAt: "2026-12-14T04:00:00Z", closedAt: "2026-12-14T04:00:30Z", netPnl: 10 }), // 09:30 IST, 30s
  trade({ openedAt: "2026-12-14T04:10:00Z", closedAt: "2026-12-14T04:20:00Z", netPnl: -4, side: "short" }), // 09:40 IST, 10 min
  trade({ openedAt: "2026-12-15T10:00:00Z", closedAt: "2026-12-15T13:00:00Z", netPnl: -6, symbol: "XAUTUSD" }), // Tue 15:30 IST, 3 h
  trade({ openedAt: "2026-12-15T10:00:00Z", closedAt: "", netPnl: 0 }), // still open: ignored
];

test("by symbol counts closed trades only, with win rate and per-trade average", () => {
  const rows = bySymbol(ts);
  const btc = rows.find((r) => r.key === "BTCUSD")!;
  assert.deepEqual([btc.trades, btc.wins, btc.losses, btc.net, btc.avg, btc.fees], [2, 1, 1, 6, 3, 2]);
  assert.equal(btc.winRate, 0.5);
  assert.equal(rows.reduce((s, r) => s + r.trades, 0), 3);
});

test("hour and weekday use the account's time zone", () => {
  assert.deepEqual(byHour(ts, "Asia/Kolkata").map((r) => [r.label, r.trades]), [["09:00–10:00", 2], ["15:00–16:00", 1]]);
  assert.deepEqual(byWeekday(ts, "Asia/Kolkata").map((r) => r.label), ["Monday", "Tuesday"]);
});

test("hold time buckets, side, and tags (untagged last)", () => {
  assert.deepEqual(byHold(ts).map((r) => r.label), ["Under 1 min", "5–15 min", "1–4 hours"]);
  assert.deepEqual(bySide(ts).map((r) => [r.label, r.net]), [["Long", 4], ["Short", -4]]);
  ts[0].journal.tags = ["breakout", "A+"];
  ts[1].journal.tags = ["breakout"];
  const tags = byTag(ts);
  assert.equal(tags.find((r) => r.label === "breakout")!.trades, 2);
  assert.equal(tags.find((r) => r.label === "No tag")!.trades, 1);
});

test("days to expiry for options", () => {
  const opt = (opened: string, expiry: string) =>
    trade({ openedAt: opened, closedAt: opened, netPnl: 1, instrument: "option", option: { underlying: "SPY", expiry, strike: 600, right: "call" } });
  const rows = byDte([opt("2026-12-15T15:00:00Z", "2026-12-15"), opt("2026-12-15T15:00:00Z", "2026-12-19"), ...ts], "America/New_York");
  assert.deepEqual(rows.map((r) => r.label), ["0 DTE (expiry day)", "2–7 days"]);
});

test("by playbook, with no-playbook last, and adherence inside one playbook", async () => {
  const { byAdherence, byPlaybook } = await import("./reports.ts");
  const mk = (net: number, playbookId?: string, checks: string[] = []) => {
    const t = trade({ openedAt: "2026-12-14T04:00:00Z", closedAt: "2026-12-14T05:00:00Z", netPnl: net });
    return { ...t, journal: { ...t.journal, playbookId, playbookChecks: checks } };
  };
  const ts2 = [mk(5, "p1", ["a", "b"]), mk(-2, "p1", ["a"]), mk(-1, "p1"), mk(3), mk(1, "gone")];
  const rows = byPlaybook(ts2, new Map([["p1", "ORB"]]));
  assert.deepEqual(rows.map((r) => [r.label, r.trades, r.net]), [["ORB", 3, 2], ["Removed playbook", 1, 1], ["No playbook", 1, 3]]);
  const adh = byAdherence(ts2.slice(0, 3), [{ id: "a" }, { id: "b" }]);
  assert.deepEqual(adh.map((r) => [r.label, r.net]), [["Every criterion met", 5], ["Some criteria missed", -2], ["Not checked", -1]]);
});

test("mistakes: costliest first, clean trades last", async () => {
  const { byMistake } = await import("./reports.ts");
  const mk = (net: number, mistakes: string[]) => {
    const t = trade({ openedAt: "2026-12-14T04:00:00Z", closedAt: "2026-12-14T05:00:00Z", netPnl: net });
    return { ...t, journal: { ...t.journal, mistakes } };
  };
  const rows = byMistake([mk(-10, ["FOMO", "No stop"]), mk(-3, ["No stop"]), mk(4, [])]);
  assert.deepEqual(rows.map((r) => [r.label, r.net]), [["No stop", -13], ["FOMO", -10], ["No mistakes logged", 4]]);
});

test("R-multiples from the planned stop, size and contract size", async () => {
  const { rMultiple, rSummary, byR } = await import("./reports.ts");
  const withStop = (net: number, stop: number | undefined, extra: Partial<Trade> = {}) => {
    const t = trade({ openedAt: "2026-12-14T04:00:00Z", closedAt: "2026-12-14T05:00:00Z", netPnl: net, avgEntry: 100, maxQty: 2, multiplier: 10, ...extra });
    return { ...t, journal: { ...t.journal, plannedStop: stop } };
  };
  // Risk = |100 − 95| × 2 × 10 = 100.
  assert.equal(rMultiple(withStop(250, 95)), 2.5);
  assert.equal(rMultiple(withStop(-100, 105)), -1, "shorts use the distance too");
  assert.equal(rMultiple(withStop(50, undefined)), undefined);
  assert.equal(rMultiple(withStop(50, 100)), undefined, "a stop at entry means no risk to divide by");
  const set = [withStop(250, 95), withStop(-100, 95), withStop(-180, 95), withStop(40, 95), withStop(10, undefined)];
  const s = rSummary(set);
  assert.equal(s.closed, 5);
  assert.equal(s.withStop, 4);
  assert.ok(Math.abs(s.totalR - 0.1) < 1e-9);
  assert.equal(s.pastStop, 1, "only the −1.8R loss went past the stop");
  assert.deepEqual(byR(set).map((r) => [r.label, r.trades]), [["Lost over 1R", 1], ["Lost up to 1R", 1], ["Made under 1R", 1], ["Made 2R or more", 1]]);
});

test("streaks by trade and by day, and the trade after a loss", async () => {
  const { streaks } = await import("./reports.ts");
  const at = (day: number, min: number, net: number) =>
    trade({ openedAt: `2026-12-${day}T04:${String(min).padStart(2, "0")}:00Z`, closedAt: `2026-12-${day}T04:${String(min + 1).padStart(2, "0")}:00Z`, netPnl: net });
  const s = streaks(
    [at(10, 0, 5), at(10, 10, 5), at(10, 20, 5), at(11, 0, -1), at(11, 10, -2), at(12, 0, 0), at(14, 0, -3), at(15, 0, -4), at(15, 10, 9)],
    "UTC",
  );
  assert.equal(s.longestWin, 3);
  assert.equal(s.longestLoss, 2);
  assert.deepEqual(s.current, { kind: "win", length: 1 });
  // Days: 10 +15, 11 −3, 12 0, 14 −3, 15 +5.
  assert.equal(s.longestGreenDays, 1);
  assert.equal(s.longestRedDays, 1, "a flat day breaks the run");
  // After losses (−1, −2, −3, −4) came −2, 0, −4, +9.
  assert.equal(s.afterLoss.trades, 4);
  assert.equal(s.afterLoss.winRate, 0.25);
  assert.equal(s.afterLoss.avgNet, 0.75);
});
