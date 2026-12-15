/*
 * thinkorswim "Account Statement" CSV importer.
 *
 * The file has several sections (Cash Balance, Futures Statements, Account
 * Order History, Account Trade History, Profits and Losses, Account Summary),
 * each a title line, a header row and data rows.
 *
 * Fills come from the Cash Balance TRD rows: they carry the broker ref #, the
 * exact time, fees and cash amount. Account Trade History rows are matched in
 * to add the position effect (TO OPEN / TO CLOSE) and order type. RAD
 * "Removed due to Expiration" rows become expiration events.
 *
 * Times in the file are in the platform's time zone (the account's timeZone),
 * not necessarily US Eastern.
 */
import { cleanCell, hashId, parseCsv, parseNumber } from "./csv.ts";
import { zonedToUtc } from "../domain/time.ts";
import type { CashEvent, Fill, OptionDetails } from "../domain/types.ts";

export interface TosParseResult {
  fills: Omit<Fill, "id">[];
  events: Omit<CashEvent, "id">[];
  warnings: string[];
  period?: string;
}

const SECTION_TITLES = [
  "Cash Balance",
  "Futures Statements",
  "Forex Statements",
  "Account Order History",
  "Account Trade History",
  "Equities",
  "Options",
  "Profits and Losses",
  "Account Summary",
];

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

type Section = { header: string[]; rows: string[][] };

function splitSections(rows: string[][]): Map<string, Section> {
  const out = new Map<string, Section>();
  let current: Section | null = null;
  for (const raw of rows) {
    const row = raw.map((c) => c.trim());
    const nonEmpty = row.filter((c) => c !== "");
    if (nonEmpty.length === 1 && SECTION_TITLES.includes(nonEmpty[0]) && row[0] === nonEmpty[0]) {
      current = { header: [], rows: [] };
      out.set(nonEmpty[0], current);
      continue;
    }
    if (!current) continue;
    if (nonEmpty.length === 0) continue;
    if (current.header.length === 0) current.header = row;
    else current.rows.push(row);
  }
  return out;
}

function col(section: Section, name: string): number {
  return section.header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
}

/** "12/1/26" + "20:27:48" in zone → ISO UTC */
function toUtc(date: string, time: string, tz: string): string | null {
  const dm = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(date.trim());
  const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(time.trim());
  if (!dm || !tm) return null;
  let y = Number(dm[3]);
  if (y < 100) y += 2000;
  return zonedToUtc(y, Number(dm[1]), Number(dm[2]), Number(tm[1]), Number(tm[2]), Number(tm[3] ?? 0), tz);
}

/** "2 DEC 26" → "2026-12-02" */
function parseExp(s: string): string | null {
  const m = /^(\d{1,2}) ([A-Z]{3}) (\d{2,4})$/.exec(s.trim().toUpperCase());
  if (!m || !MONTHS[m[2]]) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2000;
  return `${y}-${String(MONTHS[m[2]]).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export function optionSymbol(o: OptionDetails): string {
  return `${o.underlying} ${o.expiry} ${o.strike} ${o.right === "call" ? "C" : "P"}`;
}

interface ParsedDescription {
  side: "buy" | "sell";
  qty: number;
  symbol: string;
  instrument: "option" | "stock";
  option?: OptionDetails;
  multiplier: number;
  price: number;
}

/** "BOT +2 SPY 100 (Weeklys) 21 OCT 26 769 CALL @2.43 CBOE" or "SOLD -10 AIPO @12.34" */
export function parseTradeDescription(desc: string): ParsedDescription | null {
  const d = desc.trim().toUpperCase();
  const opt =
    /^(BOT|SOLD) ([+-]?[\d,.]+) ([A-Z0-9./]+) (\d+)(?: \([^)]*\))* (\d{1,2} [A-Z]{3} \d{2,4}) ([\d.]+) (CALL|PUT) @([\d.]+)/.exec(d);
  if (opt) {
    const expiry = parseExp(opt[5]);
    if (!expiry) return null;
    const option: OptionDetails = {
      underlying: opt[3],
      expiry,
      strike: Number(opt[6]),
      right: opt[7] === "CALL" ? "call" : "put",
    };
    return {
      side: opt[1] === "BOT" ? "buy" : "sell",
      qty: Math.abs(Number(opt[2].replace(/,/g, ""))),
      symbol: optionSymbol(option),
      instrument: "option",
      option,
      multiplier: Number(opt[4]),
      price: Number(opt[8]),
    };
  }
  const stk = /^(BOT|SOLD) ([+-]?[\d,.]+) ([A-Z0-9./]+) @([\d.]+)/.exec(d);
  if (stk) {
    return {
      side: stk[1] === "BOT" ? "buy" : "sell",
      qty: Math.abs(Number(stk[2].replace(/,/g, ""))),
      symbol: stk[3],
      instrument: "stock",
      multiplier: 1,
      price: Number(stk[4]),
    };
  }
  return null;
}

/** ".AAPL261202P347.5" → option details */
function parseOccLike(s: string): OptionDetails | null {
  const m = /\.([A-Z]+)(\d{2})(\d{2})(\d{2})([CP])([\d.]+)\s*$/.exec(s.trim());
  if (!m) return null;
  return {
    underlying: m[1],
    expiry: `20${m[2]}-${m[3]}-${m[4]}`,
    strike: Number(m[6]),
    right: m[5] === "C" ? "call" : "put",
  };
}

export function parseTosStatement(text: string, accountId: string, timeZone: string): TosParseResult {
  const warnings: string[] = [];
  const rows = parseCsv(text);
  const first = rows[0]?.join(",") ?? "";
  const period = /since (.+?) through (.+?)$/i.exec(first.trim());
  const sections = splitSections(rows);

  const cash = sections.get("Cash Balance");
  if (!cash) {
    return {
      fills: [],
      events: [],
      warnings: ["This doesn't look like a thinkorswim Account Statement: no Cash Balance section found."],
    };
  }

  const ci = {
    date: col(cash, "DATE"),
    time: col(cash, "TIME"),
    type: col(cash, "TYPE"),
    ref: col(cash, "REF #"),
    desc: col(cash, "DESCRIPTION"),
    misc: col(cash, "Misc Fees"),
    comm: col(cash, "Commissions & Fees"),
    amount: col(cash, "AMOUNT"),
  };

  // Trade History rows, for position effect and order type.
  const th = sections.get("Account Trade History");
  type ThRow = { time: string; side: "buy" | "sell"; qty: number; symbol: string; price: number; effect?: "open" | "close"; orderType?: string; used: boolean };
  const history: ThRow[] = [];
  if (th) {
    const ti = {
      time: col(th, "Exec Time"),
      side: col(th, "Side"),
      qty: col(th, "Qty"),
      effect: col(th, "Pos Effect"),
      symbol: col(th, "Symbol"),
      exp: col(th, "Exp"),
      strike: col(th, "Strike"),
      type: col(th, "Type"),
      price: col(th, "Price"),
      orderType: col(th, "Order Type"),
    };
    let lastTime = "";
    for (const r of th.rows) {
      const rawTime = r[ti.time] || lastTime; // multi-leg rows leave the time blank
      lastTime = rawTime;
      const [d, t] = rawTime.split(" ");
      const iso = d && t ? toUtc(d, t, timeZone) : null;
      if (!iso) continue;
      const type = (r[ti.type] ?? "").toUpperCase();
      let symbol = (r[ti.symbol] ?? "").toUpperCase();
      if (type === "CALL" || type === "PUT") {
        const expiry = parseExp(r[ti.exp] ?? "");
        if (!expiry) continue;
        symbol = optionSymbol({ underlying: symbol, expiry, strike: Number(r[ti.strike]), right: type === "CALL" ? "call" : "put" });
      }
      const eff = (r[ti.effect] ?? "").toUpperCase();
      history.push({
        time: iso,
        side: (r[ti.side] ?? "").toUpperCase() === "BUY" ? "buy" : "sell",
        qty: Math.abs(parseNumber(r[ti.qty])),
        symbol,
        price: parseNumber(r[ti.price]),
        effect: eff.includes("OPEN") ? "open" : eff.includes("CLOSE") ? "close" : undefined,
        orderType: r[ti.orderType] || undefined,
        used: false,
      });
    }
  }

  const fills: Omit<Fill, "id">[] = [];
  const events: Omit<CashEvent, "id">[] = [];
  const seen = new Map<string, number>();
  const refCount = new Map<string, number>();

  for (const r of cash.rows) {
    const type = cleanCell(r[ci.type]).toUpperCase();
    if (type !== "TRD" && type !== "RAD") continue;
    const iso = toUtc(cleanCell(r[ci.date]), cleanCell(r[ci.time]), timeZone);
    const desc = cleanCell(r[ci.desc]);
    if (!iso) {
      warnings.push(`Skipped a row with an unreadable date: ${desc.slice(0, 60)}`);
      continue;
    }
    let ref = cleanCell(r[ci.ref]);
    if (ref) {
      // One order's partial fills share a ref #, so number repeats in file order: 123, 123#2, 123#3.
      const k = (refCount.get(ref) ?? 0) + 1;
      refCount.set(ref, k);
      if (k > 1) ref = `${ref}#${k}`;
    } else {
      const base = hashId(`${iso}|${desc}|${r[ci.amount]}`);
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      ref = `h_${base}_${n}`;
    }

    if (type === "RAD") {
      if (/expiration/i.test(desc)) {
        const option = parseOccLike(desc);
        const q = /EXP:\s*([+-]?[\d.]+)/i.exec(desc);
        if (!option) {
          warnings.push(`Couldn't read the option in an expiration row: ${desc.slice(0, 80)}`);
          continue;
        }
        // Schwab logs the removal the next morning; the option really expired at the
        // 4:00 pm New York close on its expiry date.
        const [ey, em, ed] = option.expiry.split("-").map(Number);
        const closeAt = zonedToUtc(ey, em, ed, 16, 0, 0, "America/New_York");
        events.push({
          accountId,
          brokerEventId: ref,
          time: closeAt < iso ? closeAt : iso,
          kind: "expiration",
          symbol: optionSymbol(option),
          qty: q ? Number(q[1]) : undefined,
          amount: 0,
          description: desc,
        });
      }
      continue;
    }

    const p = parseTradeDescription(desc);
    if (!p) {
      warnings.push(`Couldn't read a trade row: ${desc.slice(0, 80)}`);
      continue;
    }
    const misc = parseNumber(r[ci.misc]);
    const comm = parseNumber(r[ci.comm]);
    const fee = -((Number.isNaN(misc) ? 0 : misc) + (Number.isNaN(comm) ? 0 : comm));

    // Match a Trade History row: same symbol/side/qty/price within 2 minutes.
    const t = Date.parse(iso);
    const match = history.find(
      (h) =>
        !h.used &&
        h.symbol === p.symbol &&
        h.side === p.side &&
        h.qty === p.qty &&
        Math.abs(h.price - p.price) < 1e-6 &&
        Math.abs(Date.parse(h.time) - t) <= 120_000,
    );
    if (match) match.used = true;

    fills.push({
      accountId,
      brokerFillId: ref,
      time: iso,
      symbol: p.symbol,
      instrument: p.instrument,
      option: p.option,
      side: p.side,
      qty: p.qty,
      price: p.price,
      multiplier: p.multiplier,
      fee: Math.round(fee * 1e6) / 1e6 || 0, // avoid -0
      positionEffect: match?.effect,
      orderType: match?.orderType,
      source: "csv",
    });
  }

  if (!th) warnings.push("No Account Trade History section: open/close and order type won't be shown.");
  const unmatched = history.filter((h) => !h.used).length;
  if (unmatched) warnings.push(`${unmatched} Trade History row(s) had no matching cash entry and were skipped.`);

  return { fills, events, warnings, period: period ? `${period[1]} – ${period[2]}` : undefined };
}
