import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, earningsLabel, finnhubGet, parseEarnings, parseMarketStatus, parseNews, parseProfile, todayNY } from "./finnhub.ts";

test("finnhubGet: key in a header, null on refusal or no key", async () => {
  let seen: { url: string; token: string } | undefined;
  const ok = (async (url: string, init?: RequestInit) => {
    seen = { url, token: (init?.headers as Record<string, string>)["X-Finnhub-Token"] };
    return new Response('{"isOpen":true}', { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await finnhubGet("/stock/market-status", { exchange: "US" }, { fetch: ok, key: "k" }), { isOpen: true });
  assert.equal(seen!.token, "k");
  assert.ok(!seen!.url.includes("k&") && seen!.url.endsWith("exchange=US"));
  const refused = (async () => new Response('{"error":"no access"}', { status: 403 })) as unknown as typeof fetch;
  assert.equal(await finnhubGet("/x", {}, { fetch: refused, key: "k" }), null);
  assert.equal(await finnhubGet("/x", {}, { fetch: ok, key: "" }), null);
});

test("parsers keep only what they understand", () => {
  assert.deepEqual(parseMarketStatus({ isOpen: false, session: "post-market", holiday: null }), { isOpen: false, session: "post-market", holiday: null });
  assert.equal(parseMarketStatus({}), null);
  const cal = { earningsCalendar: [
    { symbol: "WIDG", date: "2026-03-01", hour: "amc" },
    { symbol: "WIDG", date: "2026-03-20", hour: "bmo" },
    { symbol: "WIDG", date: "2026-03-10", hour: "weird" },
    { symbol: "OTHER", date: "2026-03-05", hour: "bmo" },
  ] };
  assert.deepEqual(parseEarnings(cal, "WIDG", "2026-03-02"), { date: "2026-03-10", hour: "" });
  assert.equal(parseEarnings({ earningsCalendar: [] }, "WIDG", "2026-03-02"), null);
  assert.equal(earningsLabel({ date: "2026-03-20", hour: "bmo" }), "Earnings Mar 20 before the open");
  assert.deepEqual(parseProfile({ name: "Widget Co", finnhubIndustry: "" }), { name: "Widget Co", industry: "Other" });
  assert.equal(parseProfile({}), null);
  const news = parseNews([
    { headline: "Old", source: "A", url: "https://a.test/1", datetime: 100 },
    { headline: "New", source: "B", url: "https://b.test/2", datetime: 200 },
    { headline: "New", source: "C", url: "https://c.test/3", datetime: 150 },
    { headline: "Bad link", source: "D", url: "javascript:alert(1)", datetime: 300 },
  ]);
  assert.deepEqual(news.map((n) => n.headline), ["New", "Old"]);
  assert.equal(news[0].at, 200_000);
  assert.equal(addDays("2026-02-27", 3), "2026-03-02");
  assert.equal(todayNY(Date.parse("2026-03-03T03:00:00Z")), "2026-03-02");
});
