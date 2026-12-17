/* Sync against a fake Delta server and the real database (throwaway user, deleted after). */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const hasDb = !!process.env.DATABASE_URL && !!process.env.LEDGERLINE_ENC_KEY;
const opts = { skip: hasDb ? false : "DATABASE_URL / LEDGERLINE_ENC_KEY not set" };
const run = randomUUID().slice(0, 8);

let users: typeof import("../../auth/users.ts");
let repo: typeof import("../../data/repo.ts");
let sync: typeof import("./sync.ts");
let userId = "";
let deltaId = "";

const now = Date.parse("2026-11-06T00:00:00Z");
const product = { contract_type: "perpetual_futures", contract_value: "0.001", settling_asset: { symbol: "INR" } };
const apiFill = (id: string, side: "buy" | "sell", price: string, at: string) => ({
  id, size: 10, price, commission: "22.5", created_at: at, side, order_id: 1, product_symbol: "BTCUSD", product_id: 27, settling_asset_symbol: "INR", product,
});

function fakeDelta(fills: unknown[], opt: { settle?: string } = {}) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    const u = new URL(url);
    if (u.pathname === "/v2/fills") {
      const after = u.searchParams.get("after");
      const page = after ? fills.slice(1) : fills.slice(0, 1);
      const result = opt.settle ? page.map((x) => ({ ...(x as object), settling_asset_symbol: opt.settle })) : page;
      return new Response(JSON.stringify({ success: true, result, meta: { after: after ? null : fills.length > 1 ? "p2" : null } }));
    }
    if (u.pathname === "/v2/wallet/transactions") {
      return new Response(JSON.stringify({ success: true, result: [
        { uuid: "77aa", amount: "-3.25", transaction_type: "funding", asset_symbol: "INR", created_at: "2026-11-05T08:00:00Z", meta_data: { product_symbol: "BTCUSD" } },
        { uuid: "78bb", amount: "-1.50", transaction_type: "funding", asset_symbol: "INR", created_at: "2026-11-04T15:35:00Z", product_id: 27 },
      ], meta: { after: null } }));
    }
    return new Response(JSON.stringify({ success: true, result: [] }));
  }) as unknown as typeof fetch;
  return { fetch: f, calls };
}

before(async () => {
  if (!hasDb) return;
  users = await import("../../auth/users.ts");
  repo = await import("../../data/repo.ts");
  sync = await import("./sync.ts");
  const r = await users.createOwner(`delta-${run}@example.test`, "test-password-dddd", { allowAdditional: true, seed: true });
  assert.ok(r.ok);
  userId = r.userId;
  deltaId = (await repo.forUser(userId).listAccounts()).find((a) => a.connector === "delta_india")!.id;
});

after(async () => {
  if (userId) await users.deleteUser(userId);
});

test("first sync saves fills and funding, replaces sample trades, second sync adds nothing", opts, async () => {
  const me = repo.forUser(userId);
  assert.equal(await me.hasSampleData(deltaId), true);
  assert.equal(await me.setDeltaKey(deltaId, { apiKey: "key123456", apiSecret: "secret123456" }), true);

  const fills = [apiFill("aaaa-0001", "buy", "3880000", "2026-11-04T15:32:11Z"), apiFill("aaaa-0002", "sell", "3900000", "2026-11-04T15:40:05Z")];
  const fake = fakeDelta(fills);
  const r1 = await sync.syncDeltaAccount(deltaId, { fetch: fake.fetch, now: () => now });
  assert.equal(r1.status, "ok", r1.error);
  assert.equal(r1.fillsAdded, 2);
  assert.equal(await me.hasSampleData(deltaId), false, "sample trades removed once real fills arrive");
  assert.ok(fake.calls.every((u) => u.startsWith("https://api.india.delta.exchange/v2/")));
  assert.ok(fake.calls[0].includes("start_time="), "first sync asks for a time window");

  const trades = await me.listTrades(deltaId);
  assert.equal(trades.length, 1);
  assert.equal(trades[0].grossPnl, 200);
  assert.equal(trades[0].funding, -1.5, "payment found by product id, during the trade");
  assert.equal(trades[0].netPnl, 200 - 45 - 1.5);
  assert.deepEqual(await me.unmatchedFunding(deltaId), { count: 1, total: -3.25 }, "payment after the trade closed is reported");

  const r2 = await sync.syncDeltaAccount(deltaId, { fetch: fakeDelta(fills).fetch, now: () => now });
  assert.equal(r2.fillsAdded, 0);
  const conn = await me.connection(deltaId);
  assert.equal(conn.connected, true);
  assert.equal(conn.lastRun?.status, "ok");
});

test("a CSV with the same fill ids adds nothing after an API sync", opts, async () => {
  const csv = readFileSync(new URL("../../importers/__fixtures__/delta-sample.csv", import.meta.url), "utf8")
    .replace("aa00000000000000000000000000000001", "AAAA0001").replace("aa00000000000000000000000000000002", "aaaa0002");
  const batch = await repo.forUser(userId).importCsvFile(deltaId, "delta.csv", csv);
  assert.equal(batch.fillsAdded, 2, "only the two XAUTUSD fills are new");
});

test("fills settled in USD are converted to INR at Delta India's rate", opts, async () => {
  const fake = fakeDelta([apiFill("cccc-0001", "buy", "45000", "2026-11-05T10:00:00Z")], { settle: "USD" });
  const r = await sync.syncDeltaAccount(deltaId, { fetch: fake.fetch, now: () => now });
  assert.equal(r.status, "ok", r.error);
  const fills = await repo.forUser(userId).listTrades(deltaId);
  const t = fills.find((x) => x.openedAt === "2026-11-05T10:00:00.000Z");
  assert.ok(t, "trade saved");
  assert.equal(t!.avgEntry, 45000 * 85);
  assert.equal(t!.fees, 22.5 * 85);
});

test("fills in a currency we can't convert are not saved", opts, async () => {
  const fake = fakeDelta([apiFill("cccc-0002", "buy", "45000", "2026-11-05T11:00:00Z")], { settle: "EUR" });
  const r = await sync.syncDeltaAccount(deltaId, { fetch: fake.fetch, now: () => now });
  assert.equal(r.status, "error");
  assert.match(r.error ?? "", /EUR/);
});

test("another user cannot save a key on, or read the status of, this account", opts, async () => {
  const other = await users.createOwner(`delta2-${run}@example.test`, "test-password-eeee", { allowAdditional: true, seed: false });
  assert.ok(other.ok);
  try {
    const them = repo.forUser(other.userId);
    assert.equal(await them.setDeltaKey(deltaId, { apiKey: "x".repeat(10), apiSecret: "y".repeat(10) }), false);
    assert.deepEqual(await them.connection(deltaId), { connected: false });
    assert.equal(await them.removeBrokerKey(deltaId), false);
  } finally {
    await users.deleteUser(other.userId);
  }
});

test("margin and leverage come from Delta's fill and stay with the open trade", async () => {
  const { mapFill } = await import("./mapping.ts");
  const { groupTrades } = await import("../../domain/grouping.ts");
  const base = { product_symbol: "ETHUSD", price: "3600", commission: "0.05", product: { contract_type: "perpetual_futures", contract_value: "0.01" } };
  const open = mapFill({ ...base, id: 1, size: 10, side: "sell", created_at: "2026-03-02T10:00:00Z", meta_data: { leverage: "25", new_position: { margin: "14.4", size: -10 } } }, "a", 85);
  const add = mapFill({ ...base, id: 2, size: 10, side: "sell", created_at: "2026-03-02T10:05:00Z", meta_data: { leverage: "25", new_position: { margin: "28.8", size: -20 } } }, "a", 85);
  const close = mapFill({ ...base, id: 3, size: 20, side: "buy", created_at: "2026-03-02T11:00:00Z", meta_data: { leverage: "25", new_position: { margin: "-0.0", size: 0 } } }, "a", 85);
  assert.equal(open.leverage, 25);
  assert.equal(add.margin, 2448); // 28.8 USD × 85
  assert.equal(close.margin, undefined);
  const [t] = groupTrades([open, add, close].map((f, i) => ({ ...f, id: `f${i}` })));
  assert.equal(t.margin, 2448);
  assert.equal(t.leverage, 25);
});
