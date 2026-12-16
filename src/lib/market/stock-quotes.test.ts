import { test } from "node:test";
import assert from "node:assert/strict";
import { clearQuoteCache, parseSymbols, stockQuotes } from "./stock-quotes.ts";

test("symbols: upper-cased, de-duplicated, junk and options dropped", () => {
  assert.deepEqual(parseSymbols("widg, WIDG,brk.b,XYZ 2026-04-17 7 C,../x,"), ["WIDG", "BRK.B"]);
  assert.deepEqual(parseSymbols(null), []);
});

test("quotes: key in a header not the URL, cached, bad answers skipped", async () => {
  clearQuoteCache();
  const calls: { url: string; token?: string }[] = [];
  const fake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, token: (init?.headers as Record<string, string>)["X-Finnhub-Token"] });
    const c = url.endsWith("WIDG") ? 21.5 : 0; // Finnhub answers 0 for unknown symbols
    return new Response(JSON.stringify({ c, t: 1772460000 }), { status: 200 });
  }) as unknown as typeof fetch;
  const first = await stockQuotes(["WIDG", "NOPE"], { fetch: fake, key: "k-test", now: 1_000 });
  assert.deepEqual(first, { WIDG: { price: 21.5, at: 1772460000000 } });
  assert.ok(calls.every((c) => c.token === "k-test" && !c.url.includes("k-test")));
  await stockQuotes(["WIDG"], { fetch: fake, key: "k-test", now: 5_000 });
  assert.equal(calls.length, 2, "second ask within 10 s comes from the cache");
  assert.deepEqual(await stockQuotes(["WIDG"], { fetch: fake, key: "", now: 1 }), {}, "no key, no request");
});
