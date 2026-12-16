/*
 * Robinhood "Account activity" report (Account → Reports and statements →
 * Reports → generate a CSV). Columns: Activity Date, Process Date, Settle Date,
 * Instrument, Description, Trans Code, Quantity, Price, Amount.
 *
 * - Buy / Sell are stock trades (fractional shares allowed).
 * - BTO / BTC (buy) and STO / STC (sell) are option trades; the option is in the
 *   description, e.g. "CIFR 1/15/2027 Call $7.00". 100 shares per contract.
 * - OEXP (and OASGN / OEXCS) close an option position at zero.
 * - Everything else (dividends, interest, deposits, Gold fee…) isn't a trade.
 *
 * The report has dates but no times, newest first. Trades keep the report's
 * order: each day's rows get times from 9:30 am New York, a second apart.
 * Fees: the gap between quantity × price and the amount, when it's a few cents
 * (SEC/FINRA fees); otherwise the price is taken from the amount, since
 * Robinhood rounds the price of fractional orders.
 */
import type { CashEvent, Fill, OptionDetails } from "../domain/types.ts";
import { zonedToUtc } from "../domain/time.ts";
import { cleanCell, hashId, parseCsv, parseNumber } from "./csv.ts";
import { optionSymbol } from "./tos-statement.ts";

export interface RobinhoodCsvResult {
  fills: Omit<Fill, "id">[];
  events: Omit<CashEvent, "id">[];
  warnings: string[];
}

const REQUIRED = ["Activity Date", "Instrument", "Description", "Trans Code", "Quantity", "Price", "Amount"];
const STOCK: Record<string, "buy" | "sell"> = { Buy: "buy", Sell: "sell" };
const OPTION: Record<string, { side: "buy" | "sell"; effect: "open" | "close" }> = {
  BTO: { side: "buy", effect: "open" },
  BTC: { side: "buy", effect: "close" },
  STO: { side: "sell", effect: "open" },
  STC: { side: "sell", effect: "close" },
};
const CLOSE_AT_ZERO = new Set(["OEXP", "OASGN", "OEXCS"]);
const ZONE = "America/New_York";

export function looksLikeRobinhoodCsv(text: string): boolean {
  const head = text.slice(0, 400);
  return head.includes("Trans Code") && head.includes("Activity Date");
}

/** "CIFR 1/15/2027 Call $7.00" (anywhere in the text) → option details */
export function parseRobinhoodOption(desc: string): OptionDetails | null {
  const m = /\b([A-Z][A-Z0-9.]*)\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(Call|Put)\s+\$([\d,]+(?:\.\d+)?)/i.exec(desc);
  if (!m) return null;
  return {
    underlying: m[1].toUpperCase(),
    expiry: `${m[4]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`,
    strike: Number(m[6].replace(/,/g, "")),
    right: m[5].toLowerCase() === "call" ? "call" : "put",
  };
}

function parseDate(s: string): [number, number, number] | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
  return m ? [Number(m[3]), Number(m[1]), Number(m[2])] : null;
}

const round = (n: number, dp: number) => Number(n.toFixed(dp));

export function parseRobinhoodCsv(text: string, accountId: string): RobinhoodCsvResult {
  const rows = parseCsv(text);
  const header = (rows[0] ?? []).map((h) => cleanCell(h));
  const col = (name: string) => header.indexOf(name);
  const missing = REQUIRED.filter((n) => col(n) < 0);
  if (missing.length) {
    return { fills: [], events: [], warnings: [`This doesn't look like a Robinhood account activity report (missing ${missing.join(", ")}).`] };
  }
  const get = (r: string[], name: string) => cleanCell(r[col(name)] ?? "");

  // Oldest first, keeping the report's order within a day.
  const body = rows.slice(1).filter((r) => parseDate(get(r, "Activity Date"))).reverse();

  const fills: Omit<Fill, "id">[] = [];
  const events: Omit<CashEvent, "id">[] = [];
  const warnings: string[] = [];
  const perDay = new Map<string, number>();
  const seen = new Map<string, number>();
  const held = new Map<string, number>();
  let notTrades = 0;
  let unreadable = 0;
  let unmatched = 0;
  const unmatchedSymbols = new Set<string>();

  for (const r of body) {
    const dateText = get(r, "Activity Date");
    const [y, mo, d] = parseDate(dateText)!;
    const code = get(r, "Trans Code");
    const desc = get(r, "Description").split(/\r?\n/)[0].trim();
    const stock = STOCK[code];
    const opt = OPTION[code];
    if (!stock && !opt && !CLOSE_AT_ZERO.has(code)) {
      notTrades++;
      continue;
    }

    const k = perDay.get(dateText) ?? 0;
    perDay.set(dateText, k + 1);
    const time = zonedToUtc(y, mo, d, 9, 30, k, ZONE);
    const base = hashId([dateText, code, get(r, "Instrument"), desc, get(r, "Quantity"), get(r, "Price"), get(r, "Amount")].join("|"));
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const ref = `rh_${base}_${n}`;
    const qty = Math.abs(parseNumber(get(r, "Quantity").replace(/[A-Za-z]+$/, "")));

    if (CLOSE_AT_ZERO.has(code)) {
      const option = parseRobinhoodOption(desc);
      if (!option) {
        unreadable++;
        continue;
      }
      const symbol = optionSymbol(option);
      events.push({
        accountId,
        brokerEventId: ref,
        time: zonedToUtc(y, mo, d, 16, 0, 0, ZONE),
        kind: "expiration",
        symbol,
        qty: Number.isFinite(qty) ? qty : undefined,
        amount: 0,
        description: code === "OEXP" ? desc : `${code === "OASGN" ? "Assigned" : "Exercised"}: ${desc}`,
      });
      held.delete(symbol);
      continue;
    }

    const price = parseNumber(get(r, "Price"));
    const amount = parseNumber(get(r, "Amount"));
    if (!qty || !Number.isFinite(qty) || !Number.isFinite(price) || !Number.isFinite(amount)) {
      unreadable++;
      continue;
    }
    const side = stock ?? opt!.side;
    let symbol: string;
    let option: OptionDetails | undefined;
    if (opt) {
      const o = parseRobinhoodOption(desc);
      if (!o) {
        unreadable++;
        continue;
      }
      option = o;
      symbol = optionSymbol(o);
    } else {
      symbol = get(r, "Instrument").toUpperCase();
      if (!symbol) {
        unreadable++;
        continue;
      }
    }
    const multiplier = opt ? 100 : 1;
    const gross = qty * price * multiplier;
    const cash = Math.abs(amount);
    const gap = side === "sell" ? gross - cash : cash - gross;
    let fillPrice = price;
    let fee = 0;
    if (gap >= 0.005 && gap <= Math.max(1, gross * 0.005)) fee = round(gap, 2);
    else if (Math.abs(gap) >= 0.005) fillPrice = round(cash / (qty * multiplier), 6);

    // A sell (or buy-to-close) bigger than what this report shows held: bought before it starts.
    const pos = held.get(symbol) ?? 0;
    const closing = opt ? opt.effect === "close" : side === "sell";
    if (closing) {
      const available = opt?.side === "buy" ? -pos : pos;
      if (qty > available + 1e-6) {
        unmatched++;
        unmatchedSymbols.add(opt ? option!.underlying : symbol);
      }
    }
    held.set(symbol, pos + (side === "buy" ? qty : -qty));

    fills.push({
      accountId,
      brokerFillId: ref,
      time,
      symbol,
      instrument: opt ? "option" : "stock",
      option,
      side,
      qty,
      price: fillPrice,
      multiplier,
      fee,
      positionEffect: opt?.effect,
      source: "csv",
    });
  }

  if (fills.length) warnings.push("Robinhood's report has dates but no times, so trades are shown in the report's order from 9:30 am New York time.");
  if (unmatched)
    warnings.push(
      `${unmatched} sell${unmatched === 1 ? "" : "s"} (${[...unmatchedSymbols].slice(0, 6).join(", ")}) had no matching buy in this report, so ${unmatched === 1 ? "it was" : "they were"} probably bought earlier. Import an older report too, or they'll show as shorts.`,
    );
  if (unreadable) warnings.push(`${unreadable} trade row${unreadable === 1 ? "" : "s"} couldn't be read and ${unreadable === 1 ? "was" : "were"} skipped.`);
  if (notTrades) warnings.push(`${notTrades} row${notTrades === 1 ? "" : "s"} that aren't trades (dividends, interest, deposits, fees) were left out.`);
  return { fills, events, warnings };
}
