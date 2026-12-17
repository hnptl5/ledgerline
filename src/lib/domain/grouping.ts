import type { CashEvent, Fill, Trade } from "./types.ts";

/** Stable key for the journal entry of a trade, survives regrouping. */
export function tradeKey(t: Pick<Trade, "accountId" | "symbol" | "openedAt">): string {
  return `${t.accountId}|${t.symbol}|${t.openedAt}`;
}

/** URL-safe id derived from the trade key. */
export function tradeIdFromKey(key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `t_${(h >>> 0).toString(36)}_${key.length.toString(36)}`;
}

const EPS = 1e-9;

interface Working {
  trade: Trade;
  position: number; // signed
  entryQty: number;
  entryNotional: number;
  exitQty: number;
  exitNotional: number;
  cash: number; // signed cash flow before fees, in account currency
}

function start(fill: Fill, signedQty: number): Working {
  return {
    trade: {
      id: "",
      accountId: fill.accountId,
      symbol: fill.symbol,
      instrument: fill.instrument,
      option: fill.option,
      side: signedQty > 0 ? "long" : "short",
      openedAt: fill.time,
      maxQty: 0,
      multiplier: fill.multiplier,
      avgEntry: 0,
      grossPnl: 0,
      fees: 0,
      funding: 0,
      netPnl: 0,
      fillIds: [],
      closedByExpiry: false,
    },
    position: 0,
    entryQty: 0,
    entryNotional: 0,
    exitQty: 0,
    exitNotional: 0,
    cash: 0,
  };
}

function finish(w: Working, closedAt?: string): Trade {
  const t = w.trade;
  t.avgEntry = w.entryQty > 0 ? w.entryNotional / w.entryQty : 0;
  t.avgExit = w.exitQty > 0 ? w.exitNotional / w.exitQty : undefined;
  t.closedAt = closedAt;
  // Realised P&L only counts once the position is flat; open trades show 0 gross.
  t.grossPnl = closedAt ? round(w.cash) : 0;
  t.fees = round(t.fees);
  t.netPnl = closedAt ? round(t.grossPnl - t.fees) : round(-t.fees);
  if (!closedAt) {
    t.openQty = round(Math.abs(w.position));
    t.openCash = round(w.cash);
  }
  t.id = tradeIdFromKey(tradeKey(t));
  return t;
}

function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * Group fills into trades: one trade per symbol from flat → position → flat.
 * Scale-ins and partial exits stay in the same trade. A fill that flips the
 * position (long 2 → sell 3) closes the trade and opens a new one with the
 * remainder. Expiration events close whatever is left at a price of 0.
 */
export function groupTrades(fills: Fill[], events: CashEvent[] = []): Trade[] {
  type Item = { kind: "fill"; fill: Fill } | { kind: "expiry"; ev: CashEvent };
  const items: Item[] = [
    ...fills.map((fill) => ({ kind: "fill" as const, fill })),
    ...events.filter((e) => e.kind === "expiration" && e.symbol).map((ev) => ({ kind: "expiry" as const, ev })),
  ];
  items.sort((a, b) => {
    const ta = a.kind === "fill" ? a.fill.time : a.ev.time;
    const tb = b.kind === "fill" ? b.fill.time : b.ev.time;
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });

  const open = new Map<string, Working>();
  const done: Trade[] = [];

  for (const item of items) {
    if (item.kind === "expiry") {
      const key = `${item.ev.accountId}|${item.ev.symbol}`;
      const w = open.get(key);
      if (!w) continue;
      const qty = Math.abs(w.position);
      w.exitQty += qty;
      // exitNotional += qty * 0
      w.trade.closedByExpiry = true;
      w.position = 0;
      done.push(finish(w, item.ev.time));
      open.delete(key);
      continue;
    }

    const f = item.fill;
    const key = `${f.accountId}|${f.symbol}`;
    let remaining = f.side === "buy" ? f.qty : -f.qty;

    while (Math.abs(remaining) > EPS) {
      let w = open.get(key);
      if (!w) {
        w = start(f, remaining);
        open.set(key, w);
      }
      const sameDirection = w.position === 0 || Math.sign(w.position) === Math.sign(remaining);
      // How much of this fill applies to the current trade.
      const applied = sameDirection
        ? remaining
        : Math.sign(remaining) * Math.min(Math.abs(remaining), Math.abs(w.position));
      const share = Math.abs(applied) / f.qty;
      const fee = f.fee * share;

      w.trade.fillIds.includes(f.id) || w.trade.fillIds.push(f.id);
      w.trade.fees += fee;
      w.cash += -applied * f.price * f.multiplier;
      if (sameDirection) {
        w.entryQty += Math.abs(applied);
        w.entryNotional += Math.abs(applied) * f.price;
      } else {
        w.exitQty += Math.abs(applied);
        w.exitNotional += Math.abs(applied) * f.price;
      }
      w.position += applied;
      w.trade.maxQty = Math.max(w.trade.maxQty, Math.abs(w.position));
      remaining -= applied;
      // Delta's margin is for the position after the whole fill, so it belongs to whichever trade is still open then.
      if (f.margin != null && Math.abs(remaining) <= EPS && Math.abs(w.position) > EPS && f.margin > (w.trade.margin ?? 0)) {
        w.trade.margin = f.margin;
        w.trade.leverage = f.leverage;
      }

      if (Math.abs(w.position) < EPS) {
        w.position = 0;
        done.push(finish(w, f.time));
        open.delete(key);
      }
    }
  }

  for (const w of open.values()) done.push(finish(w));
  return done.sort((a, b) => (a.openedAt < b.openedAt ? 1 : a.openedAt > b.openedAt ? -1 : 0));
}

/**
 * Adds perpetual funding payments to the trades that were open when they were
 * paid: same account and symbol, openedAt ≤ payment time ≤ closedAt (or still open).
 * A payment without a symbol goes to the one trade open at that moment, if exactly one.
 * Delta books funding a moment after the funding time, so a trade closed in the
 * FUNDING_GRACE_MS before the payment still gets it when nothing is open.
 * Mutates `trades` (funding, netPnl) and returns the payments it couldn't place.
 */
export const FUNDING_GRACE_MS = 5 * 60_000;

export function attachFunding(trades: Trade[], events: CashEvent[]): CashEvent[] {
  const unmatched: CashEvent[] = [];
  const openAt = (t: Trade, time: string) => t.openedAt <= time && (!t.closedAt || time <= t.closedAt);
  const justClosed = (t: Trade, time: string) => {
    if (!t.closedAt || t.openedAt > time || t.closedAt > time) return false;
    return Date.parse(time) - Date.parse(t.closedAt) <= FUNDING_GRACE_MS;
  };
  for (const ev of events) {
    if (ev.kind !== "funding" || !ev.amount) continue;
    const mine = trades.filter((t) => t.accountId === ev.accountId && (!ev.symbol || t.symbol === ev.symbol));
    let candidates = mine.filter((t) => openAt(t, ev.time));
    if (!candidates.length) candidates = mine.filter((t) => justClosed(t, ev.time)).sort((a, b) => (a.closedAt! < b.closedAt! ? 1 : -1)).slice(0, 1);
    const target = ev.symbol ? candidates[0] : candidates.length === 1 ? candidates[0] : undefined;
    if (!target) {
      unmatched.push(ev);
      continue;
    }
    target.funding = round(target.funding + ev.amount);
    target.netPnl = round(target.netPnl + ev.amount);
  }
  return unmatched;
}
