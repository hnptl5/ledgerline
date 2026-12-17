/*
 * Postgres data access, scoped to one user. Every function checks that the
 * broker account belongs to `userId`; a foreign account id behaves as missing.
 * No Next.js imports, so tests can call forUser() with any user.
 */
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client.ts";
import { attachFunding, groupTrades, tradeKey } from "../domain/grouping.ts";
import { MOODS, type BrokerAccount, type CashEvent, type Fill, type ImportBatch, type JournalDay, type Mood, type Trade, type Playbook, type Screenshot, type TradeJournal, type TradingRule } from "../domain/types.ts";
import { parseTosStatement } from "../importers/tos-statement.ts";
import { looksLikeDeltaCsv, parseDeltaCsv } from "../importers/delta-csv.ts";
import { looksLikeRobinhoodCsv, parseRobinhoodCsv } from "../importers/robinhood-csv.ts";
import { matchTimes } from "../importers/robinhood-times.ts";
import { seal } from "../crypto/secrets.ts";
import type { Goals } from "../domain/goals.ts";
import { isDisplayZone, NEW_ACCOUNT_BROKERS } from "../domain/zones.ts";
import { SHOT_MAX_BYTES, SHOTS_PER_ITEM, sniffImage } from "../domain/images.ts";

const { brokerAccount, brokerSecret, fill, cashEvent, tradeJournal, importBatch, syncRun, journalDay, tradingRule, playbook, accountGoal, screenshot } = schema;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date written YYYY-MM-DD. */
export function isDay(s: string): boolean {
  return DAY_RE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
}

export type JournaledTrade = Trade & { journal: TradeJournal; sample: boolean };

export interface TradeFilter {
  from?: string; // YYYY-MM-DD inclusive, by open time (UTC date)
  to?: string;
  symbol?: string;
  result?: "win" | "loss" | "open";
  tag?: string;
  side?: "long" | "short";
  /** A playbook id, or "none" for trades without one. */
  playbook?: string;
  mistake?: string;
}

type FillRow = typeof fill.$inferSelect;
type EventRow = typeof cashEvent.$inferSelect;
type AccountRow = typeof brokerAccount.$inferSelect;

const iso = (s: string) => new Date(s).toISOString();

function toAccount(r: AccountRow): BrokerAccount {
  return {
    id: r.id,
    name: r.name,
    connector: r.connector as BrokerAccount["connector"],
    currency: r.currency as BrokerAccount["currency"],
    timeZone: r.timeZone,
    displayZone: r.displayZone ?? undefined,
    createdAt: iso(r.createdAt),
  };
}

function toFill(r: FillRow): Fill {
  return {
    id: r.id,
    accountId: r.accountId,
    brokerFillId: r.brokerFillId,
    orderId: r.orderId ?? undefined,
    time: iso(r.time),
    symbol: r.symbol,
    instrument: r.instrument as Fill["instrument"],
    option: r.option ?? undefined,
    side: r.side as Fill["side"],
    qty: r.qty,
    price: r.price,
    multiplier: r.multiplier,
    fee: r.fee,
    positionEffect: (r.positionEffect ?? undefined) as Fill["positionEffect"],
    orderType: r.orderType ?? undefined,
    leverage: r.leverage ?? undefined,
    margin: r.margin ?? undefined,
    source: r.source as Fill["source"],
  };
}

function toEvent(r: EventRow): CashEvent {
  return {
    id: r.id,
    accountId: r.accountId,
    brokerEventId: r.brokerEventId,
    time: iso(r.time),
    kind: r.kind as CashEvent["kind"],
    symbol: r.symbol ?? undefined,
    qty: r.qty ?? undefined,
    amount: r.amount,
    description: r.description,
  };
}

function toJournal(j: typeof tradeJournal.$inferSelect): TradeJournal {
  return {
    tradeKey: j.tradeKey,
    notes: j.notes,
    tags: j.tags,
    plannedStop: j.plannedStop ?? undefined,
    plannedTarget: j.plannedTarget ?? undefined,
    playbookId: j.playbookId ?? undefined,
    playbookChecks: j.playbookChecks,
    mistakes: j.mistakes,
  };
}

function emptyJournal(key: string): TradeJournal {
  return { tradeKey: key, notes: "", tags: [], playbookChecks: [], mistakes: [] };
}

/** Trade keys look like `accountId|symbol|openedAt`. */
export function accountIdFromKey(key: string): string {
  return key.split("|")[0] ?? "";
}

export function forUser(userId: string) {
  const db = getDb();

  async function listAccounts(): Promise<BrokerAccount[]> {
    const rows = await db.select().from(brokerAccount).where(eq(brokerAccount.userId, userId)).orderBy(asc(brokerAccount.createdAt), asc(brokerAccount.name));
    return rows.map(toAccount);
  }

  async function getAccount(id: string): Promise<BrokerAccount | undefined> {
    const [row] = await db.select().from(brokerAccount).where(and(eq(brokerAccount.id, id), eq(brokerAccount.userId, userId))).limit(1);
    return row ? toAccount(row) : undefined;
  }

  async function owns(accountId: string): Promise<boolean> {
    return !!(await getAccount(accountId));
  }

  async function tradesFor(accountId: string): Promise<{ trades: JournaledTrade[]; fills: Fill[]; unmatched: CashEvent[] }> {
    if (!(await owns(accountId))) return { trades: [], fills: [], unmatched: [] };
    const [fillRows, eventRows, journalRows] = await Promise.all([
      db.select().from(fill).where(eq(fill.accountId, accountId)).orderBy(asc(fill.time)),
      db.select().from(cashEvent).where(eq(cashEvent.accountId, accountId)),
      db.select().from(tradeJournal).where(eq(tradeJournal.accountId, accountId)),
    ]);
    const fills = fillRows.map(toFill);
    const journals = new Map<string, TradeJournal>(journalRows.map((j) => [j.tradeKey, toJournal(j)]));
    const sampleIds = new Set(fills.filter((f) => f.source === "seed").map((f) => f.id));
    const events = eventRows.map(toEvent);
    const grouped = groupTrades(fills, events);
    const unmatched = attachFunding(grouped, events);
    const trades = grouped.map((t) => {
      const key = tradeKey(t);
      return { ...t, journal: journals.get(key) ?? emptyJournal(key), sample: t.fillIds.every((id) => sampleIds.has(id)) };
    });
    return { trades, fills, unmatched };
  }

  /** Funding payments that no trade was open for (shown on the dashboard so nothing is silently lost). */
  async function unmatchedFunding(accountId: string): Promise<{ count: number; total: number }> {
    const { unmatched } = await tradesFor(accountId);
    return { count: unmatched.length, total: Math.round(unmatched.reduce((s, e) => s + e.amount, 0) * 100) / 100 };
  }

  async function listTrades(accountId: string, filter: TradeFilter = {}): Promise<JournaledTrade[]> {
    const { trades } = await tradesFor(accountId);
    return trades.filter((t) => {
      if (filter.from && t.openedAt.slice(0, 10) < filter.from) return false;
      if (filter.to && t.openedAt.slice(0, 10) > filter.to) return false;
      if (filter.symbol && !t.symbol.toLowerCase().includes(filter.symbol.toLowerCase())) return false;
      if (filter.result === "open" && t.closedAt) return false;
      if (filter.result === "win" && !(t.closedAt && t.netPnl > 0)) return false;
      if (filter.result === "loss" && !(t.closedAt && t.netPnl < 0)) return false;
      if (filter.tag && !t.journal.tags.includes(filter.tag)) return false;
      if (filter.side && t.side !== filter.side) return false;
      if (filter.playbook === "none" ? t.journal.playbookId : filter.playbook && t.journal.playbookId !== filter.playbook) return false;
      if (filter.mistake && !t.journal.mistakes.includes(filter.mistake)) return false;
      return true;
    });
  }

  async function getTrade(accountId: string, tradeId: string): Promise<{ trade: JournaledTrade; fills: Fill[] } | undefined> {
    const { trades, fills } = await tradesFor(accountId);
    const trade = trades.find((t) => t.id === tradeId);
    if (!trade) return undefined;
    const ids = new Set(trade.fillIds);
    return { trade, fills: fills.filter((f) => ids.has(f.id)) };
  }

  async function listTags(accountId: string): Promise<string[]> {
    const { trades } = await tradesFor(accountId);
    return [...new Set(trades.flatMap((t) => t.journal.tags))].sort((a, b) => a.localeCompare(b));
  }

  async function listMistakes(accountId: string): Promise<string[]> {
    const { trades } = await tradesFor(accountId);
    return [...new Set(trades.flatMap((t) => t.journal.mistakes))].sort((a, b) => a.localeCompare(b));
  }

  /**
   * One change applied to many trades. Keys from accounts the user doesn't own
   * are skipped. Returns how many trades were changed.
   */
  async function bulkUpdate(
    keys: string[],
    change: { addTag?: string } | { addMistake?: string } | { playbookId: string | null },
  ): Promise<number> {
    const unique = [...new Set(keys)].slice(0, 1000);
    let pb: Playbook | undefined;
    if ("playbookId" in change && change.playbookId) {
      pb = await getPlaybook(change.playbookId);
      if (!pb) return 0;
    }
    const label = (s: string | undefined) => (s ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
    const accounts = [...new Set(unique.map(accountIdFromKey))];
    const mine = new Set((await Promise.all(accounts.map(async (a) => ((await owns(a)) ? a : null)))).filter((a): a is string => !!a));
    const keysOk = unique.filter((k) => mine.has(accountIdFromKey(k)));
    if (!keysOk.length) return 0;
    const existing = new Map(
      (await db.select().from(tradeJournal).where(and(inArray(tradeJournal.accountId, [...mine]), inArray(tradeJournal.tradeKey, keysOk)))).map((r) => [
        r.tradeKey,
        toJournal(r),
      ]),
    );
    const now = new Date().toISOString();
    const rows: (typeof tradeJournal.$inferInsert)[] = [];
    for (const key of keysOk) {
      const j = existing.get(key) ?? emptyJournal(key);
      let { tags, mistakes, playbookChecks } = j;
      let playbookId = j.playbookId ?? null;
      if ("addTag" in change) {
        const t = label(change.addTag);
        if (!t || tags.includes(t)) continue;
        tags = [...tags, t].slice(0, 30);
      } else if ("addMistake" in change) {
        const m = label(change.addMistake);
        if (!m || mistakes.includes(m)) continue;
        mistakes = [...mistakes, m].slice(0, 30);
      } else {
        if (playbookId === (pb?.id ?? null)) continue;
        playbookId = pb?.id ?? null;
        playbookChecks = [];
      }
      rows.push({ accountId: accountIdFromKey(key), tradeKey: key, notes: j.notes, tags, mistakes, playbookId, playbookChecks, updatedAt: now });
    }
    if (!rows.length) return 0;
    // Each row carries the trade's full tags/mistakes/playbook, so taking the new values is safe.
    await db
      .insert(tradeJournal)
      .values(rows)
      .onConflictDoUpdate({
        target: [tradeJournal.accountId, tradeJournal.tradeKey],
        set: {
          tags: sql`excluded.tags`,
          mistakes: sql`excluded.mistakes`,
          playbookId: sql`excluded.playbook_id`,
          playbookChecks: sql`excluded.playbook_checks`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    const n = rows.length;
    return n;
  }

  async function updateJournal(
    key: string,
    patch: Partial<Pick<TradeJournal, "notes" | "tags" | "plannedStop" | "plannedTarget" | "playbookId" | "playbookChecks" | "mistakes">>,
  ): Promise<TradeJournal | undefined> {
    const accountId = accountIdFromKey(key);
    if (!(await owns(accountId))) return undefined;
    // A playbook must be the user's own; checks must be that playbook's criteria.
    let pb: Playbook | undefined;
    if (patch.playbookId) {
      pb = await getPlaybook(patch.playbookId);
      if (!pb) return undefined;
    }
    const set: Partial<typeof tradeJournal.$inferInsert> = { updatedAt: new Date().toISOString() };
    if (patch.notes !== undefined) set.notes = patch.notes;
    if (patch.tags !== undefined) set.tags = patch.tags;
    if (patch.mistakes !== undefined) set.mistakes = patch.mistakes;
    if ("plannedStop" in patch) set.plannedStop = patch.plannedStop ?? null;
    if ("plannedTarget" in patch) set.plannedTarget = patch.plannedTarget ?? null;
    if ("playbookId" in patch) {
      set.playbookId = pb?.id ?? null;
      const ids = new Set(pb?.criteria.map((c) => c.id) ?? []);
      set.playbookChecks = [...new Set(patch.playbookChecks ?? [])].filter((id) => ids.has(id));
    }
    const [row] = await db
      .insert(tradeJournal)
      .values({ accountId, tradeKey: key, notes: "", tags: [], ...set })
      .onConflictDoUpdate({ target: [tradeJournal.accountId, tradeJournal.tradeKey], set })
      .returning();
    return toJournal(row);
  }

  /** Robinhood rows already brought in through the connector (exact times) aren't added again from a CSV. */
  async function skipConnectorFills<T extends { fills: Omit<Fill, "id">[]; warnings: string[] }>(accountId: string, parsed: T): Promise<T> {
    const have = await db.select().from(fill).where(and(eq(fill.accountId, accountId), eq(fill.source, "api")));
    if (!have.length) return parsed;
    const execs = have.map((r) => ({ symbol: r.symbol, side: r.side as "buy" | "sell", qty: Number(r.qty), price: Number(r.price), time: new Date(r.time).toISOString() }));
    const refs = parsed.fills.map((f, i) => ({ id: String(i), symbol: f.symbol, side: f.side, qty: f.qty, price: f.price, time: f.time }));
    const { unmatched } = matchTimes(refs, execs);
    const keep = new Set(unmatched.map((u) => Number(u.id)));
    const skipped = parsed.fills.length - keep.size;
    if (!skipped) return parsed;
    return {
      ...parsed,
      fills: parsed.fills.filter((_, i) => keep.has(i)),
      warnings: [`${skipped} trade${skipped === 1 ? " was" : "s were"} already here from the Robinhood connector (with exact times), so ${skipped === 1 ? "it was" : "they were"} skipped.`, ...parsed.warnings.filter((w) => !/no times/.test(w) || keep.size > 0)],
    };
  }

  async function importCsvFile(accountId: string, fileName: string, text: string): Promise<ImportBatch> {
    const account = await getAccount(accountId);
    if (!account) throw new Error("Unknown account");
    let parsed: { fills: Omit<Fill, "id">[]; events: Omit<CashEvent, "id">[]; warnings: string[] };
    if (account.connector === "delta_india") {
      const d = parseDeltaCsv(text, accountId);
      parsed = { fills: d.fills, events: [], warnings: d.warnings };
      if (!looksLikeDeltaCsv(text) && d.fills.length === 0) parsed.warnings = ["This doesn't look like a Delta trade history CSV."];
    } else if (account.connector === "robinhood_csv") {
      parsed = parseRobinhoodCsv(text, accountId);
      parsed = await skipConnectorFills(accountId, parsed);
    } else {
      parsed = parseTosStatement(text, accountId, account.timeZone);
      if (looksLikeRobinhoodCsv(text)) parsed.warnings = ["This is a Robinhood report. Switch to your Robinhood account (or add one in Settings), then import it there."];
    }
    return saveFills(accountId, { source: "csv", fileName }, parsed);
  }

  async function listImports(accountId: string): Promise<ImportBatch[]> {
    if (!(await owns(accountId))) return [];
    const rows = await db.select().from(importBatch).where(eq(importBatch.accountId, accountId)).orderBy(desc(importBatch.at)).limit(50);
    return rows.map(toBatch);
  }

  async function hasSampleData(accountId: string): Promise<boolean> {
    if (!(await owns(accountId))) return false;
    const rows = await db.select({ id: fill.id }).from(fill).where(and(eq(fill.accountId, accountId), eq(fill.source, "seed"))).limit(1);
    return rows.length > 0;
  }

  async function clearSampleData(accountId: string): Promise<number> {
    if (!(await owns(accountId))) return 0;
    const res = await db.delete(fill).where(and(eq(fill.accountId, accountId), eq(fill.source, "seed"))).returning({ id: fill.id });
    return res.length;
  }

  /** Stores a Delta API key encrypted. The plaintext never leaves the server. */
  async function setDeltaKey(accountId: string, creds: { apiKey: string; apiSecret: string }): Promise<boolean> {
    const account = await getAccount(accountId);
    if (!account || account.connector !== "delta_india") return false;
    const sealed = seal(JSON.stringify(creds), accountId);
    await db
      .insert(brokerSecret)
      .values({ accountId, ...sealed, updatedAt: new Date().toISOString() })
      .onConflictDoUpdate({ target: brokerSecret.accountId, set: { ...sealed, updatedAt: new Date().toISOString() } });
    return true;
  }

  async function removeBrokerKey(accountId: string): Promise<boolean> {
    if (!(await owns(accountId))) return false;
    await db.delete(brokerSecret).where(eq(brokerSecret.accountId, accountId));
    return true;
  }

  /** Connection status for display. Never returns the key itself. */
  async function connection(accountId: string): Promise<{ connected: boolean; since?: string; lastRun?: SyncRunView }> {
    if (!(await owns(accountId))) return { connected: false };
    const [sec] = await db.select({ updatedAt: brokerSecret.updatedAt }).from(brokerSecret).where(eq(brokerSecret.accountId, accountId)).limit(1);
    const [run] = await db.select().from(syncRun).where(eq(syncRun.accountId, accountId)).orderBy(desc(syncRun.startedAt)).limit(1);
    return {
      connected: !!sec,
      since: sec ? iso(sec.updatedAt) : undefined,
      lastRun: run ? { status: run.status as SyncRunView["status"], startedAt: iso(run.startedAt), finishedAt: run.finishedAt ? iso(run.finishedAt) : undefined, fillsAdded: run.fillsAdded, error: run.error ?? undefined } : undefined,
    };
  }

  /** Accounts of this user among `ids` (used to check bulk requests). */
  async function ownedAmong(ids: string[]): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await db.select({ id: brokerAccount.id }).from(brokerAccount).where(and(eq(brokerAccount.userId, userId), inArray(brokerAccount.id, ids)));
    return rows.map((r) => r.id);
  }

  /* Screenshots --------------------------------------------------------- */

  /** A trade (by key) or a journal day of an account. */
  type ShotTarget = { tradeKey: string } | { accountId: string; day: string };

  async function resolveTarget(t: ShotTarget) {
    if ("tradeKey" in t) {
      const accountId = accountIdFromKey(t.tradeKey);
      if (!t.tradeKey.includes("|") || !(await owns(accountId))) return undefined;
      return { accountId, where: and(eq(screenshot.accountId, accountId), eq(screenshot.tradeKey, t.tradeKey)), values: { tradeKey: t.tradeKey } };
    }
    if (!isDay(t.day) || !(await owns(t.accountId))) return undefined;
    return { accountId: t.accountId, where: and(eq(screenshot.accountId, t.accountId), eq(screenshot.day, t.day)), values: { day: t.day } };
  }

  const shotMeta = { id: screenshot.id, width: screenshot.width, height: screenshot.height, caption: screenshot.caption, createdAt: screenshot.createdAt };

  async function listShots(t: ShotTarget): Promise<Screenshot[]> {
    const r = await resolveTarget(t);
    if (!r) return [];
    const rows = await db.select(shotMeta).from(screenshot).where(r.where).orderBy(asc(screenshot.createdAt));
    return rows.map((x) => ({ ...x, createdAt: iso(x.createdAt) }));
  }

  /** Days in a range that have screenshots, for the journal feed. */
  async function shotCountsByDay(accountId: string, from: string, to: string): Promise<Map<string, number>> {
    if (!(await owns(accountId))) return new Map();
    const rows = await db
      .select({ day: screenshot.day, n: sql<number>`count(*)::int` })
      .from(screenshot)
      .where(and(eq(screenshot.accountId, accountId), sql`${screenshot.day} between ${from} and ${to}`))
      .groupBy(screenshot.day);
    return new Map(rows.map((r) => [r.day!, r.n]));
  }

  async function addShot(
    t: ShotTarget,
    img: { bytes: Uint8Array; width: number; height: number; caption?: string },
  ): Promise<Screenshot | { error: string }> {
    const r = await resolveTarget(t);
    if (!r) return { error: "That trade or day wasn't found." };
    const mime = sniffImage(img.bytes);
    if (!mime) return { error: "That file isn't a PNG, JPEG or WebP image." };
    if (img.bytes.length > SHOT_MAX_BYTES) return { error: "That image is too large, even after shrinking. Try a smaller crop." };
    const dim = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10000;
    if (!dim(img.width) || !dim(img.height)) return { error: "The image size couldn't be read." };
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(screenshot).where(r.where);
    if (n >= SHOTS_PER_ITEM) return { error: `Up to ${SHOTS_PER_ITEM} screenshots each. Delete one to add another.` };
    const id = `shot_${randomUUID()}`;
    await db.insert(screenshot).values({
      id,
      accountId: r.accountId,
      ...r.values,
      mime,
      bytes: Buffer.from(img.bytes),
      width: img.width,
      height: img.height,
      caption: (img.caption ?? "").trim().slice(0, 200),
    });
    const [row] = await db.select(shotMeta).from(screenshot).where(eq(screenshot.id, id));
    return { ...row, createdAt: iso(row.createdAt) };
  }

  async function ownedShot(id: string) {
    const ids = (await listAccounts()).map((a) => a.id);
    if (!ids.length || !/^shot_[\w-]{1,64}$/.test(id)) return undefined;
    return and(eq(screenshot.id, id), inArray(screenshot.accountId, ids));
  }

  /** The image itself, only for its owner. */
  async function getShotImage(id: string): Promise<{ mime: string; bytes: Buffer } | undefined> {
    const where = await ownedShot(id);
    if (!where) return undefined;
    const [row] = await db.select({ mime: screenshot.mime, bytes: screenshot.bytes }).from(screenshot).where(where).limit(1);
    return row;
  }

  async function setShotCaption(id: string, caption: string): Promise<boolean> {
    const where = await ownedShot(id);
    if (!where) return false;
    const res = await db.update(screenshot).set({ caption: caption.trim().slice(0, 200) }).where(where).returning({ id: screenshot.id });
    return res.length > 0;
  }

  async function deleteShot(id: string): Promise<boolean> {
    const where = await ownedShot(id);
    if (!where) return false;
    const res = await db.delete(screenshot).where(where).returning({ id: screenshot.id });
    return res.length > 0;
  }

  /* Accounts and labels ------------------------------------------------ */

  const cleanName = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 60);

  /** Rename an account or set its display zone (null = broker default). */
  async function updateAccount(id: string, patch: { name?: string; displayZone?: string | null }): Promise<BrokerAccount | undefined> {
    if (!(await owns(id))) return undefined;
    const set: Partial<typeof brokerAccount.$inferInsert> = {};
    if (patch.name !== undefined) {
      const n = cleanName(patch.name);
      if (!n) return undefined;
      set.name = n;
    }
    if (patch.displayZone !== undefined) {
      if (patch.displayZone !== null && !isDisplayZone(patch.displayZone)) return undefined;
      set.displayZone = patch.displayZone;
    }
    if (Object.keys(set).length) await db.update(brokerAccount).set(set).where(and(eq(brokerAccount.id, id), eq(brokerAccount.userId, userId)));
    return getAccount(id);
  }

  const MAX_ACCOUNTS = 10;

  /** A further account with one of the supported brokers. */
  async function addAccount(input: { name: string; connector: string }): Promise<BrokerAccount | { error: string }> {
    const broker = NEW_ACCOUNT_BROKERS[input.connector as keyof typeof NEW_ACCOUNT_BROKERS];
    if (!broker) return { error: "Pick a broker from the list." };
    const name = cleanName(input.name);
    if (!name) return { error: "Give the account a name." };
    const existing = await listAccounts();
    if (existing.length >= MAX_ACCOUNTS) return { error: `You can have up to ${MAX_ACCOUNTS} accounts.` };
    if (existing.some((a) => a.name.toLowerCase() === name.toLowerCase())) return { error: "You already have an account with that name." };
    const id = `acc_${randomUUID()}`;
    await db.insert(brokerAccount).values({ id, userId, name, connector: input.connector, currency: broker.currency, timeZone: broker.timeZone });
    return (await getAccount(id))!;
  }

  type LabelKind = "tags" | "mistakes";

  async function journalRows() {
    const ids = (await listAccounts()).map((a) => a.id);
    return ids.length ? db.select().from(tradeJournal).where(inArray(tradeJournal.accountId, ids)) : [];
  }

  /** Every tag or mistake the user has used, with how many trades carry it (all accounts). */
  async function listLabels(kind: LabelKind): Promise<{ name: string; trades: number }[]> {
    const counts = new Map<string, number>();
    for (const r of await journalRows()) for (const l of r[kind]) counts.set(l, (counts.get(l) ?? 0) + 1);
    return [...counts].map(([name, trades]) => ({ name, trades })).sort((a, b) => b.trades - a.trades || a.name.localeCompare(b.name));
  }

  /**
   * Rename a label on every trade (merging into `to` if it already exists there),
   * or remove it when `to` is null. Returns how many trades changed.
   */
  async function relabel(kind: LabelKind, from: string, to: string | null): Promise<number> {
    const target = to === null ? null : cleanName(to);
    if (target === "" || target === from) return 0;
    const rows = (await journalRows()).filter((r) => r[kind].includes(from));
    if (!rows.length) return 0;
    const now = new Date().toISOString();
    const values = rows.map((r) => {
      const next = r[kind].flatMap((l) => (l === from ? (target ? [target] : []) : [l]));
      return { ...r, [kind]: [...new Set(next)], updatedAt: now };
    });
    await db
      .insert(tradeJournal)
      .values(values)
      .onConflictDoUpdate({
        target: [tradeJournal.accountId, tradeJournal.tradeKey],
        set: kind === "tags" ? { tags: sql`excluded.tags`, updatedAt: sql`excluded.updated_at` } : { mistakes: sql`excluded.mistakes`, updatedAt: sql`excluded.updated_at` },
      });
    return rows.length;
  }

  /* Goals --------------------------------------------------------------- */

  async function getGoals(accountId: string): Promise<Goals> {
    if (!(await owns(accountId))) return {};
    const [r] = await db.select().from(accountGoal).where(eq(accountGoal.accountId, accountId)).limit(1);
    if (!r) return {};
    const g: Goals = {};
    if (r.dailyMaxLoss != null) g.dailyMaxLoss = r.dailyMaxLoss;
    if (r.maxLossPerTrade != null) g.maxLossPerTrade = r.maxLossPerTrade;
    if (r.maxTradesPerDay != null) g.maxTradesPerDay = r.maxTradesPerDay;
    if (r.dailyProfitGoal != null) g.dailyProfitGoal = r.dailyProfitGoal;
    if (r.monthlyGoal != null) g.monthlyGoal = r.monthlyGoal;
    return g;
  }

  /** Blank or non-positive values clear that goal. */
  async function saveGoals(accountId: string, g: Goals): Promise<Goals | undefined> {
    if (!(await owns(accountId))) return undefined;
    const money = (v: number | undefined) => (v != null && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);
    const count = (v: number | undefined) => (v != null && Number.isInteger(v) && v >= 1 && v <= 1000 ? v : null);
    const set = {
      dailyMaxLoss: money(g.dailyMaxLoss),
      maxLossPerTrade: money(g.maxLossPerTrade),
      maxTradesPerDay: count(g.maxTradesPerDay),
      dailyProfitGoal: money(g.dailyProfitGoal),
      monthlyGoal: money(g.monthlyGoal),
      updatedAt: new Date().toISOString(),
    };
    await db.insert(accountGoal).values({ accountId, ...set }).onConflictDoUpdate({ target: accountGoal.accountId, set });
    return getGoals(accountId);
  }

  /* Playbooks ---------------------------------------------------------- */

  const toPlaybook = (r: typeof playbook.$inferSelect): Playbook => ({ id: r.id, name: r.name, description: r.description, criteria: r.criteria });

  /** Active playbooks; with `includeArchived`, every one (for naming old trades). */
  async function listPlaybooks(includeArchived = false): Promise<Playbook[]> {
    const rows = await db
      .select()
      .from(playbook)
      .where(includeArchived ? eq(playbook.userId, userId) : and(eq(playbook.userId, userId), isNull(playbook.archivedAt)))
      .orderBy(asc(playbook.createdAt));
    return rows.map(toPlaybook);
  }

  /** Includes archived ones, so old trades still show their setup's name. */
  async function getPlaybook(id: string): Promise<Playbook | undefined> {
    const [r] = await db.select().from(playbook).where(and(eq(playbook.id, id), eq(playbook.userId, userId))).limit(1);
    return r ? toPlaybook(r) : undefined;
  }

  /** Criteria keep their ids when edited so trades' ticks survive; new lines get new ids. */
  function cleanPlaybook(input: { name: string; description: string; criteria: { id?: string; text: string }[] }) {
    const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
    const seen = new Set<string>();
    const criteria = input.criteria
      .map((c) => ({ id: c.id && /^c_[\w-]{1,64}$/.test(c.id) ? c.id : `c_${randomUUID()}`, text: c.text.trim().replace(/\s+/g, " ").slice(0, 200) }))
      .filter((c) => c.text && !seen.has(c.id) && seen.add(c.id))
      .slice(0, 30);
    return { name, description: input.description.trim().slice(0, 5000), criteria };
  }

  async function createPlaybook(input: { name: string; description: string; criteria: { id?: string; text: string }[] }): Promise<Playbook | undefined> {
    const v = cleanPlaybook(input);
    if (!v.name) return undefined;
    const [r] = await db.insert(playbook).values({ id: `p_${randomUUID()}`, userId, ...v }).returning();
    return toPlaybook(r);
  }

  async function updatePlaybook(id: string, input: { name: string; description: string; criteria: { id?: string; text: string }[] }): Promise<Playbook | undefined> {
    const v = cleanPlaybook(input);
    if (!v.name) return undefined;
    const [r] = await db
      .update(playbook)
      .set({ ...v, updatedAt: new Date().toISOString() })
      .where(and(eq(playbook.id, id), eq(playbook.userId, userId)))
      .returning();
    return r ? toPlaybook(r) : undefined;
  }

  /** Archived, not deleted: trades keep their link and the setup's history. */
  async function archivePlaybook(id: string): Promise<boolean> {
    const r = await db
      .update(playbook)
      .set({ archivedAt: new Date().toISOString() })
      .where(and(eq(playbook.id, id), eq(playbook.userId, userId)))
      .returning({ id: playbook.id });
    return r.length > 0;
  }

  /* Daily journal ------------------------------------------------------ */

  function toDay(r: typeof journalDay.$inferSelect): JournalDay {
    return {
      day: r.day,
      plan: r.plan,
      review: r.review,
      rating: r.rating ?? undefined,
      mood: (r.mood as Mood | null) ?? undefined,
      followed: r.followed,
      updatedAt: iso(r.updatedAt),
    };
  }

  async function getJournalDay(accountId: string, day: string): Promise<JournalDay | undefined> {
    if (!isDay(day) || !(await owns(accountId))) return undefined;
    const [r] = await db.select().from(journalDay).where(and(eq(journalDay.accountId, accountId), eq(journalDay.day, day))).limit(1);
    return r ? toDay(r) : undefined;
  }

  /** Journal entries in [from, to] (inclusive), newest first. */
  async function listJournalDays(accountId: string, from: string, to: string): Promise<JournalDay[]> {
    if (!isDay(from) || !isDay(to) || !(await owns(accountId))) return [];
    const rows = await db.select().from(journalDay).where(eq(journalDay.accountId, accountId)).orderBy(desc(journalDay.day));
    return rows.filter((r) => r.day >= from && r.day <= to).map(toDay);
  }

  async function saveJournalDay(
    accountId: string,
    day: string,
    entry: { plan: string; review: string; rating?: number; mood?: string; followed: string[] },
  ): Promise<JournalDay | undefined> {
    if (!isDay(day) || !(await owns(accountId))) return undefined;
    const mine = new Set((await listRules()).map((r) => r.id));
    const set = {
      plan: entry.plan.slice(0, 20_000),
      review: entry.review.slice(0, 20_000),
      rating: entry.rating && Number.isInteger(entry.rating) && entry.rating >= 1 && entry.rating <= 5 ? entry.rating : null,
      mood: MOODS.includes(entry.mood as Mood) ? entry.mood! : null,
      followed: [...new Set(entry.followed)].filter((id) => mine.has(id)),
      updatedAt: new Date().toISOString(),
    };
    const [r] = await db
      .insert(journalDay)
      .values({ accountId, day, ...set })
      .onConflictDoUpdate({ target: [journalDay.accountId, journalDay.day], set })
      .returning();
    return toDay(r);
  }

  /** The user's active rules, in order. */
  async function listRules(): Promise<TradingRule[]> {
    const rows = await db
      .select({ id: tradingRule.id, text: tradingRule.text })
      .from(tradingRule)
      .where(and(eq(tradingRule.userId, userId), isNull(tradingRule.archivedAt)))
      .orderBy(asc(tradingRule.position), asc(tradingRule.createdAt));
    return rows;
  }

  async function addRule(text: string): Promise<TradingRule | undefined> {
    const clean = text.trim().replace(/\s+/g, " ").slice(0, 200);
    if (!clean) return undefined;
    const [{ top }] = await db.select({ top: max(tradingRule.position) }).from(tradingRule).where(eq(tradingRule.userId, userId));
    const [r] = await db
      .insert(tradingRule)
      .values({ id: `r_${randomUUID()}`, userId, text: clean, position: (top ?? 0) + 1 })
      .returning({ id: tradingRule.id, text: tradingRule.text });
    return r;
  }

  /** Archived, not deleted, so past days keep their ticks. */
  async function archiveRule(id: string): Promise<boolean> {
    const r = await db
      .update(tradingRule)
      .set({ archivedAt: new Date().toISOString() })
      .where(and(eq(tradingRule.id, id), eq(tradingRule.userId, userId)))
      .returning({ id: tradingRule.id });
    return r.length > 0;
  }

  return { listShots, shotCountsByDay, addShot, getShotImage, setShotCaption, deleteShot, updateAccount, addAccount, listLabels, relabel, getGoals, saveGoals, listMistakes, bulkUpdate, listPlaybooks, getPlaybook, createPlaybook, updatePlaybook, archivePlaybook, getJournalDay, listJournalDays, saveJournalDay, listRules, addRule, archiveRule, listAccounts, getAccount, unmatchedFunding, listTrades, getTrade, listTags, updateJournal, importCsvFile, setDeltaKey, removeBrokerKey, connection, listImports, hasSampleData, clearSampleData, ownedAmong };
}

function toBatch(r: typeof importBatch.$inferSelect): ImportBatch {
  return {
    id: r.id,
    accountId: r.accountId,
    at: iso(r.at),
    source: r.source as ImportBatch["source"],
    fileName: r.fileName ?? undefined,
    fillsFound: r.fillsFound,
    fillsAdded: r.fillsAdded,
    duplicates: r.duplicates,
    warnings: r.warnings,
  };
}

export type UserStore = ReturnType<typeof forUser>;

export interface SyncRunView {
  status: "running" | "ok" | "error";
  startedAt: string;
  finishedAt?: string;
  fillsAdded: number;
  error?: string;
}

/**
 * Inserts fills and events for an account the caller has already checked, skipping
 * ones we have (by broker id). The first real fills replace any sample trades.
 * Used by CSV imports and API syncs alike.
 */
export async function saveFills(
  accountId: string,
  meta: { source: "csv" | "api"; fileName?: string },
  parsed: { fills: Omit<Fill, "id">[]; events: Omit<CashEvent, "id">[]; warnings: string[] },
): Promise<ImportBatch> {
  const db = getDb();
  const batchId = `imp_${randomUUID()}`;
  await db.insert(importBatch).values({
    id: batchId, accountId, source: meta.source, fileName: meta.fileName?.slice(0, 200) ?? null,
    fillsFound: parsed.fills.length, fillsAdded: 0, duplicates: 0, warnings: parsed.warnings,
  });
  let added = 0;
  const rows = parsed.fills.map((f) => ({
    ...f,
    id: `f_${randomUUID()}`,
    accountId,
    option: f.option ?? null,
    orderId: f.orderId ?? null,
    positionEffect: f.positionEffect ?? null,
    orderType: f.orderType ?? null,
    leverage: f.leverage ?? null,
    margin: f.margin ?? null,
    importId: batchId,
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const res = await db.insert(fill).values(rows.slice(i, i + 200)).onConflictDoNothing({ target: [fill.accountId, fill.brokerFillId] }).returning({ id: fill.id });
    added += res.length;
  }
  if (parsed.events.length) {
    await db
      .insert(cashEvent)
      .values(parsed.events.map((e) => ({ ...e, id: `e_${randomUUID()}`, accountId, symbol: e.symbol ?? null, qty: e.qty ?? null })))
      .onConflictDoNothing({ target: [cashEvent.accountId, cashEvent.brokerEventId] });
  }
  if (added > 0) await db.delete(fill).where(and(eq(fill.accountId, accountId), eq(fill.source, "seed")));
  const [batch] = await db.update(importBatch).set({ fillsAdded: added, duplicates: parsed.fills.length - added }).where(eq(importBatch.id, batchId)).returning();
  return toBatch(batch);
}
