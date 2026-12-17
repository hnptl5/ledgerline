/*
 * Delta India sync: pulls fills (and funding payments) with the account's
 * encrypted read-only key and saves the new ones. Called by "Sync now", by the
 * stale check when you open the app, and by the cron route.
 * Callers that act for a signed-in user must check ownership first.
 */
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb, schema } from "../../db/client.ts";
import { open } from "../../crypto/secrets.ts";
import { saveFills } from "../../data/repo.ts";
import type { Currency, Fill } from "../../domain/types.ts";
import { DeltaError, deltaGet, deltaGetAll, type DeltaCreds } from "./client.ts";
import { conversionRate, currencyProblem, mapFill, mapFunding, settlingAsset, DELTA_INR_PER_USD, type DeltaApiFill, type DeltaApiTx } from "./mapping.ts";

const { brokerAccount, brokerSecret, fill, syncRun } = schema;

export const HISTORY_DAYS = 90; // first sync goes back ~3 months
export const STALE_MINUTES = 15;
const OVERLAP_MS = 2 * 86_400_000; // re-read the last 2 days in case fills arrived late

type Opts = { fetch?: typeof fetch; now?: () => number };

export async function loadCreds(accountId: string): Promise<DeltaCreds | null> {
  const [s] = await getDb().select().from(brokerSecret).where(eq(brokerSecret.accountId, accountId)).limit(1);
  if (!s) return null;
  return JSON.parse(open({ keyVersion: s.keyVersion, iv: s.iv, ciphertext: s.ciphertext, tag: s.tag }, accountId)) as DeltaCreds;
}

/** Checks a key before saving it: can it read balances and fills? */
export async function testDeltaKey(creds: DeltaCreds, opts: Opts = {}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await deltaGet("/v2/wallet/balances", {}, creds, opts);
    await deltaGet("/v2/fills", { page_size: 1 }, creds, opts);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof DeltaError ? err.message : "Couldn't reach Delta. Try again in a minute." };
  }
}

/** Fills saved before margin was kept (or from a CSV) get Delta's leverage and margin; nothing else changes. */
export async function addMissingMargin(accountId: string, mapped: Omit<Fill, "id">[]): Promise<number> {
  const db = getDb();
  let n = 0;
  for (const f of mapped) {
    if (f.margin == null && f.leverage == null) continue;
    const res = await db
      .update(fill)
      .set({ margin: f.margin ?? null, leverage: f.leverage ?? null })
      .where(and(eq(fill.accountId, accountId), eq(fill.brokerFillId, f.brokerFillId), isNull(fill.margin)))
      .returning({ id: fill.id });
    n += res.length;
  }
  return n;
}

export async function syncDeltaAccount(accountId: string, opts: Opts = {}): Promise<{ status: "ok" | "error"; fillsAdded: number; error?: string }> {
  const db = getDb();
  const now = opts.now?.() ?? Date.now();
  const [account] = await db.select().from(brokerAccount).where(eq(brokerAccount.id, accountId)).limit(1);
  if (!account || account.connector !== "delta_india") return { status: "error", fillsAdded: 0, error: "Not a Delta account." };

  const runId = `sync_${randomUUID()}`;
  await db.insert(syncRun).values({ id: runId, accountId, status: "running" });
  const finish = async (status: "ok" | "error", fillsAdded: number, error?: string) => {
    await db.update(syncRun).set({ status, fillsAdded, error: error ?? null, finishedAt: new Date().toISOString() }).where(eq(syncRun.id, runId));
    return { status, fillsAdded, error };
  };

  try {
    const creds = await loadCreds(accountId);
    if (!creds) return finish("error", 0, "No API key saved.");

    const [last] = await db
      .select({ t: sql<string>`max(${fill.time})` })
      .from(fill)
      .where(and(eq(fill.accountId, accountId), ne(fill.source, "seed")));
    const from = last?.t ? new Date(last.t).getTime() - OVERLAP_MS : now - HISTORY_DAYS * 86_400_000;
    const window = { start_time: Math.floor(from) * 1000, end_time: Math.floor(now) * 1000, page_size: 50 }; // microseconds

    const fillsRes = await deltaGetAll<DeltaApiFill>("/v2/fills", window, creds, opts);
    const cur = account.currency as Currency;
    const problem = currencyProblem(fillsRes.items, cur);
    if (problem) return finish("error", 0, problem);

    const warnings: string[] = [];
    if (!fillsRes.complete) warnings.push("More fills than one sync reads; the next sync continues.");

    let funding: DeltaApiTx[] = [];
    try {
      const tx = await deltaGetAll<DeltaApiTx>(
        "/v2/wallet/transactions",
        // Few rows, so always re-read the full history; duplicates are skipped on insert.
        { ...window, start_time: Math.floor(now - HISTORY_DAYS * 86_400_000) * 1000, transaction_types: "funding" },
        creds,
        opts,
      );
      funding = tx.items.filter((t) => t.transaction_type === "funding");
      const odd = funding.filter((t) => conversionRate(t.asset_symbol == null ? undefined : String(t.asset_symbol), cur) === null);
      if (odd.length) warnings.push(`${odd.length} funding payment(s) in another currency were skipped.`);
      funding = funding.filter((t) => !odd.includes(t));
    } catch (err) {
      warnings.push(`Funding payments not read: ${err instanceof DeltaError ? err.message : "error"}`);
    }

    const mapped = fillsRes.items.map((f) => mapFill(f, accountId, conversionRate(settlingAsset(f), cur) ?? 1));
    const ids = mapped.map((f) => f.brokerFillId);
    const have = new Set<string>();
    const storedPrice = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 500) {
      const rows = await db
        .select({ id: fill.brokerFillId, price: fill.price, source: fill.source })
        .from(fill)
        .where(and(eq(fill.accountId, accountId), inArray(fill.brokerFillId, ids.slice(i, i + 500))));
      rows.forEach((r) => {
        have.add(r.id);
        if (r.source === "csv") storedPrice.set(r.id, r.price);
      });
    }
    // Fills we also have from a CSV must agree on price; if not, the INR rate has changed.
    const drift = mapped.find((f) => {
      const p = storedPrice.get(f.brokerFillId);
      return p != null && p > 0 && Math.abs(f.price / p - 1) > 0.005;
    });
    if (drift) {
      return finish("error", 0, `Delta's prices no longer match your CSV at ₹${DELTA_INR_PER_USD} per dollar (e.g. ${drift.symbol}), so nothing was saved. Delta may have changed its conversion rate.`);
    }
    const fresh = mapped.filter((f) => !have.has(f.brokerFillId));
    await addMissingMargin(accountId, mapped.filter((f) => have.has(f.brokerFillId)));
    const symbols = new Map<number, string>();
    for (const f of fillsRes.items) if (f.product_id != null) symbols.set(f.product_id, f.product_symbol);
    const events = funding.map((t) => mapFunding(t, accountId, symbols, conversionRate(t.asset_symbol == null ? undefined : String(t.asset_symbol), cur) ?? 1));

    let added = 0;
    if (fresh.length || events.length) {
      const batch = await saveFills(accountId, { source: "api" }, { fills: fresh, events, warnings });
      added = batch.fillsAdded;
    }
    return finish("ok", added, warnings.length ? warnings.join(" ") : undefined);
  } catch (err) {
    const msg = err instanceof DeltaError ? err.message : "Sync failed. It will be tried again.";
    if (!(err instanceof DeltaError)) console.error("delta sync failed", accountId, err instanceof Error ? err.message : "unknown");
    return finish("error", 0, msg);
  }
}

/** Delta accounts with a saved key whose last sync is older than `minutes` (and not running right now). */
async function staleAccounts(minutes: number, userId?: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ id: brokerAccount.id })
    .from(brokerAccount)
    .innerJoin(brokerSecret, eq(brokerSecret.accountId, brokerAccount.id))
    .where(userId ? and(eq(brokerAccount.connector, "delta_india"), eq(brokerAccount.userId, userId)) : eq(brokerAccount.connector, "delta_india"));
  const out: string[] = [];
  const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
  for (const { id } of rows) {
    const [recent] = await db
      .select({ id: syncRun.id })
      .from(syncRun)
      .where(and(eq(syncRun.accountId, id), gt(syncRun.startedAt, cutoff)))
      .orderBy(desc(syncRun.startedAt))
      .limit(1);
    if (!recent) out.push(id);
  }
  return out;
}

export async function syncStale(opts: { userId?: string; minutes?: number } = {}) {
  const ids = await staleAccounts(opts.minutes ?? STALE_MINUTES, opts.userId);
  const results = [];
  for (const id of ids) results.push({ accountId: id, ...(await syncDeltaAccount(id)) });
  return results;
}

/**
 * Delta India only accepts API keys from whitelisted Indian IP addresses, so
 * the hosted server (Vercel, Singapore) can't sync; your own computer does,
 * with scripts/sync-delta.ts. Set DELTA_SERVER_SYNC=on once the server has a
 * fixed Indian IP that's whitelisted on the key.
 */
export function deltaSyncHere(): boolean {
  return !process.env.VERCEL || process.env.DELTA_SERVER_SYNC === "on";
}
