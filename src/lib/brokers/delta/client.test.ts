import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { deltaGet, deltaGetAll, sign } from "./client.ts";

const creds = { apiKey: "key123456", apiSecret: "secret123456" };

test("signature is HMAC-SHA256 hex of method+timestamp+path+query+body", () => {
  const expected = createHmac("sha256", "s").update("GET1700000000/v2/fills?page_size=1").digest("hex");
  assert.equal(sign("s", "GET", "1700000000", "/v2/fills", "?page_size=1"), expected);
});

test("sends GET with api-key, seconds timestamp, signature and User-Agent", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ success: true, result: [] }), { status: 200 });
  }) as unknown as typeof fetch;
  await deltaGet("/v2/fills", { page_size: 1 }, creds, { fetch: fake, now: () => 1_700_000_000_123 });
  assert.equal(seen!.url, "https://api.india.delta.exchange/v2/fills?page_size=1");
  const h = seen!.init.headers as Record<string, string>;
  assert.equal(seen!.init.method, "GET");
  assert.equal(h["api-key"], "key123456");
  assert.equal(h.timestamp, "1700000000");
  assert.equal(h.signature, sign("secret123456", "GET", "1700000000", "/v2/fills", "?page_size=1"));
  assert.ok(h["User-Agent"]);
});

test("refuses any path that isn't a read endpoint", async () => {
  const fake = (async () => new Response("{}")) as unknown as typeof fetch;
  for (const p of ["/v2/orders", "/v2/positions/change_margin", "/v2/orders/batch"]) {
    await assert.rejects(deltaGet(p, {}, creds, { fetch: fake }), /not a read-only/);
  }
});

test("follows after-cursors", async () => {
  const pages = [
    { success: true, result: [1, 2], meta: { after: "c1" } },
    { success: true, result: [3], meta: { after: null } },
  ];
  const urls: string[] = [];
  const fake = (async (url: string) => {
    urls.push(url);
    return new Response(JSON.stringify(pages.shift()));
  }) as unknown as typeof fetch;
  const r = await deltaGetAll<number>("/v2/fills", { page_size: 2 }, creds, { fetch: fake });
  assert.deepEqual(r.items, [1, 2, 3]);
  assert.ok(urls[1].includes("after=c1"));
});

test("maps errors to plain messages without leaking the key", async () => {
  const fake = (async () => new Response(JSON.stringify({ success: false, error: { code: "invalid_api_key" } }), { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(deltaGet("/v2/fills", {}, creds, { fetch: fake }), (e: Error) => /didn't accept/.test(e.message) && !e.message.includes("key123456"));
});

test("an IP-whitelist refusal says so, even though Delta sends it as 401", async () => {
  const fake = (async () => new Response(JSON.stringify({ success: false, error: { code: "ip_not_whitelisted_for_api_key" } }), { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(deltaGet("/v2/fills", {}, creds, { fetch: fake }), (e: Error) => /whitelist/i.test(e.message) && !/didn't accept/.test(e.message));
  const other = (async () => new Response(JSON.stringify({ success: false, error: { code: "something_new" } }), { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(deltaGet("/v2/fills", {}, creds, { fetch: other }), (e: Error) => e.message.includes("something_new"));
});

test("each funding payment gets its own id, with or without uuid", async () => {
  const { txId } = await import("./mapping.ts");
  const base = { amount: "-0.1", transaction_type: "funding", created_at: "2026-12-04T08:02:12Z" };
  assert.equal(txId({ ...base, uuid: "abc" }), "tx_abc");
  assert.equal(txId({ ...base, id: 5 }), "tx_5");
  assert.notEqual(txId({ ...base, product_id: 27 }), txId({ ...base, product_id: 131253 }));
  assert.ok(!txId(base).includes("undefined"));
});
