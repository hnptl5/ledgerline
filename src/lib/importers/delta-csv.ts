/*
 * Delta Exchange India "Trade History" CSV (Transaction Log → Trade History → download).
 * Columns: Time, Contract, Fill Type, Filled Qty, Exec.Price, Value Notional, Value,
 * Fill ID, Side, Fee rate, Rebate, Fees paid, Order Type, Order Price, Order Qty,
 * Unfilled Qty, Order ID, Client Order ID, Status.
 * Prices, notional and fees are INR. Value / Filled Qty = contract size (e.g. 0.001 BTC).
 */
import type { Fill } from "../domain/types.ts";
import { classify, normaliseFillId } from "../brokers/delta/instrument.ts";
import { cleanCell, parseCsv, parseNumber } from "./csv.ts";

export interface DeltaCsvResult {
  fills: Omit<Fill, "id">[];
  warnings: string[];
}

const REQUIRED = ["Time", "Contract", "Filled Qty", "Exec.Price", "Value", "Fill ID", "Side", "Fees paid"];

/** "2026-12-15 19:51:43.959219+05:30 IST Asia/Kolkata" → ISO UTC */
export function parseDeltaTime(s: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?([+-]\d{2}:\d{2}|Z)?/.exec(s.trim());
  if (!m) return null;
  const frac = (m[3] ?? "").slice(0, 4); // keep milliseconds
  const d = new Date(`${m[1]}T${m[2]}${frac}${m[4] ?? "+05:30"}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function looksLikeDeltaCsv(text: string): boolean {
  const head = text.slice(0, 400);
  return head.includes("Fill ID") && head.includes("Exec.Price");
}

export function parseDeltaCsv(text: string, accountId: string): DeltaCsvResult {
  const rows = parseCsv(text);
  const warnings: string[] = [];
  const header = (rows[0] ?? []).map((h) => cleanCell(h));
  const col = (name: string) => header.indexOf(name);
  const missing = REQUIRED.filter((n) => col(n) < 0);
  if (missing.length) {
    return { fills: [], warnings: [`This doesn't look like a Delta trade history file (missing ${missing.join(", ")}).`] };
  }
  const get = (r: string[], name: string) => (col(name) >= 0 ? cleanCell(r[col(name)] ?? "") : "");

  const fills: Omit<Fill, "id">[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    if (r.every((c) => !c.trim())) continue;
    const status = get(r, "Status").toLowerCase();
    if (status && status !== "cleared") { skipped++; continue; }
    const time = parseDeltaTime(get(r, "Time"));
    const symbol = get(r, "Contract");
    const qty = parseNumber(get(r, "Filled Qty"));
    const price = parseNumber(get(r, "Exec.Price"));
    const value = parseNumber(get(r, "Value"));
    const side = get(r, "Side").toLowerCase();
    const fillId = get(r, "Fill ID");
    if (!time || !symbol || !qty || qty <= 0 || price == null || !fillId || (side !== "buy" && side !== "sell")) { skipped++; continue; }

    const feesPaid = parseNumber(get(r, "Fees paid")) ?? 0;
    const rebate = parseNumber(get(r, "Rebate")) ?? 0;
    const { instrument, option } = classify(symbol);
    fills.push({
      accountId,
      brokerFillId: normaliseFillId(fillId),
      orderId: get(r, "Order ID") || undefined,
      time,
      symbol,
      instrument,
      option,
      side,
      qty,
      price,
      multiplier: value && qty ? Number((value / qty).toPrecision(12)) : 1,
      // Rebates come back to you, so they lower the fee (and can make it negative).
      fee: Number((feesPaid - rebate).toFixed(6)) || 0,
      orderType: get(r, "Order Type") || undefined,
      source: "csv",
    });
  }
  if (skipped) warnings.push(`${skipped} row${skipped === 1 ? "" : "s"} skipped (not a cleared fill, or unreadable).`);
  return { fills, warnings };
}
