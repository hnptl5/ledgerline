import "server-only";
/*
 * Fake data layer: a JSON file in .data/ (git-ignored). Every function here has
 * the signature the real Postgres layer (replica-backend) will keep, so screens
 * never change when the storage does.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { groupTrades, tradeKey } from "../domain/grouping.ts";
import type { BrokerAccount, CashEvent, Fill, ImportBatch, Trade, TradeJournal } from "../domain/types.ts";
import { parseTosStatement } from "../importers/tos-statement.ts";
import { SEED_ACCOUNTS, seedDeltaFills } from "./seed.ts";

interface DB {
  version: 1;
  accounts: BrokerAccount[];
  fills: Fill[];
  events: CashEvent[];
  journals: Record<string, TradeJournal>;
  imports: ImportBatch[];
}

const FILE = path.join(process.cwd(), ".data", "store.json");
/*
 * Next bundles server actions and pages as separate module instances, so a
 * module-level cache would give each its own copy. Keep one per process.
 */
const g = globalThis as unknown as { __llStore?: { db: DB | null; loading: Promise<DB> | null; writing: Promise<void> } };
const shared = (g.__llStore ??= { db: null, loading: null, writing: Promise.resolve() });

async function load(): Promise<DB> {
  if (shared.db) return shared.db;
  shared.loading ??= (async () => {
    let db: DB;
    try {
      db = JSON.parse(await readFile(FILE, "utf8")) as DB;
    } catch {
      db = { version: 1, accounts: SEED_ACCOUNTS, fills: seedDeltaFills(), events: [], journals: {}, imports: [] };
      await save(db);
    }
    shared.db = db;
    return db;
  })();
  return shared.loading;
}

async function save(db: DB): Promise<void> {
  shared.writing = shared.writing.then(async () => {
    await mkdir(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(db));
    await rename(tmp, FILE);
  });
  return shared.writing;
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/* Accounts ---------------------------------------------------------------- */

export async function listAccounts(): Promise<BrokerAccount[]> {
  return (await load()).accounts;
}

export async function getAccount(id: string): Promise<BrokerAccount | undefined> {
  return (await load()).accounts.find((a) => a.id === id);
}

/* Trades ------------------------------------------------------------------ */

export type JournaledTrade = Trade & { journal: TradeJournal; sample: boolean };

function emptyJournal(key: string): TradeJournal {
  return { tradeKey: key, notes: "", tags: [] };
}

async function tradesFor(accountId: string): Promise<{ trades: JournaledTrade[]; fills: Fill[] }> {
  const db = await load();
  const fills = db.fills.filter((f) => f.accountId === accountId);
  const events = db.events.filter((e) => e.accountId === accountId);
  const sampleIds = new Set(fills.filter((f) => f.source === "seed").map((f) => f.id));
  const trades = groupTrades(fills, events).map((t) => {
    const key = tradeKey(t);
    return { ...t, journal: db.journals[key] ?? emptyJournal(key), sample: t.fillIds.every((id) => sampleIds.has(id)) };
  });
  return { trades, fills };
}

export interface TradeFilter {
  from?: string; // YYYY-MM-DD inclusive, by open time (UTC date)
  to?: string;
  symbol?: string;
  result?: "win" | "loss" | "open";
  tag?: string;
}

export async function listTrades(accountId: string, filter: TradeFilter = {}): Promise<JournaledTrade[]> {
  const { trades } = await tradesFor(accountId);
  return trades.filter((t) => {
    if (filter.from && t.openedAt.slice(0, 10) < filter.from) return false;
    if (filter.to && t.openedAt.slice(0, 10) > filter.to) return false;
    if (filter.symbol && !t.symbol.toLowerCase().includes(filter.symbol.toLowerCase())) return false;
    if (filter.result === "open" && t.closedAt) return false;
    if (filter.result === "win" && !(t.closedAt && t.netPnl > 0)) return false;
    if (filter.result === "loss" && !(t.closedAt && t.netPnl < 0)) return false;
    if (filter.tag && !t.journal.tags.includes(filter.tag)) return false;
    return true;
  });
}

export async function getTrade(
  accountId: string,
  tradeId: string,
): Promise<{ trade: JournaledTrade; fills: Fill[] } | undefined> {
  const { trades, fills } = await tradesFor(accountId);
  const trade = trades.find((t) => t.id === tradeId);
  if (!trade) return undefined;
  const ids = new Set(trade.fillIds);
  return { trade, fills: fills.filter((f) => ids.has(f.id)).sort((a, b) => (a.time < b.time ? -1 : 1)) };
}

export async function listTags(accountId: string): Promise<string[]> {
  const { trades } = await tradesFor(accountId);
  return [...new Set(trades.flatMap((t) => t.journal.tags))].sort((a, b) => a.localeCompare(b));
}

export async function updateJournal(
  key: string,
  patch: Partial<Pick<TradeJournal, "notes" | "tags" | "plannedStop" | "plannedTarget">>,
): Promise<TradeJournal> {
  const db = await load();
  const current = db.journals[key] ?? emptyJournal(key);
  const next = { ...current, ...patch, tradeKey: key };
  db.journals[key] = next;
  await save(db);
  return next;
}

/* Imports ----------------------------------------------------------------- */

export async function importTosStatement(accountId: string, fileName: string, text: string): Promise<ImportBatch> {
  const db = await load();
  const account = db.accounts.find((a) => a.id === accountId);
  if (!account) throw new Error("Unknown account");
  const parsed = parseTosStatement(text, accountId, account.timeZone);

  const have = new Set(db.fills.filter((f) => f.accountId === accountId).map((f) => f.brokerFillId));
  const haveEv = new Set(db.events.filter((e) => e.accountId === accountId).map((e) => e.brokerEventId));
  let added = 0;
  for (const f of parsed.fills) {
    if (have.has(f.brokerFillId)) continue;
    db.fills.push({ ...f, id: newId("f") });
    have.add(f.brokerFillId);
    added++;
  }
  for (const e of parsed.events) {
    if (haveEv.has(e.brokerEventId)) continue;
    db.events.push({ ...e, id: newId("e") });
  }

  const batch: ImportBatch = {
    id: newId("imp"),
    accountId,
    at: new Date().toISOString(),
    source: "csv",
    fileName,
    fillsFound: parsed.fills.length,
    fillsAdded: added,
    duplicates: parsed.fills.length - added,
    warnings: parsed.warnings,
  };
  db.imports.unshift(batch);
  await save(db);
  return batch;
}

export async function listImports(accountId: string): Promise<ImportBatch[]> {
  return (await load()).imports.filter((i) => i.accountId === accountId);
}

export async function hasSampleData(accountId: string): Promise<boolean> {
  return (await load()).fills.some((f) => f.accountId === accountId && f.source === "seed");
}

export async function clearSampleData(accountId: string): Promise<number> {
  const db = await load();
  const before = db.fills.length;
  db.fills = db.fills.filter((f) => !(f.accountId === accountId && f.source === "seed"));
  await save(db);
  return before - db.fills.length;
}
