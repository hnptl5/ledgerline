/*
 * Robinhood fills from order history, read through Claude's Robinhood
 * connector (read-only order tools only). Each execution keeps Robinhood's own
 * id, so pulling the same orders again adds nothing. Exact time and price;
 * stock fees as Robinhood reports them (option executions carry none).
 */
import type { Fill, OptionDetails } from "../../domain/types.ts";

export interface RobinhoodExecution {
  id: string;
  symbol: string; // ticker, or "CIFR 2027-01-15 7 C" for options
  side: "buy" | "sell";
  qty: number;
  price: number;
  fee: number;
  time: string; // ISO UTC
  option?: OptionDetails;
  positionEffect?: "open" | "close";
}

export function executionsToFills(executions: RobinhoodExecution[], accountId: string): { fills: Omit<Fill, "id">[]; warnings: string[] } {
  const fills: Omit<Fill, "id">[] = [];
  let bad = 0;
  for (const e of executions) {
    const ok = e.id && e.symbol && (e.side === "buy" || e.side === "sell") && e.qty > 0 && Number.isFinite(e.price) && !Number.isNaN(Date.parse(e.time));
    if (!ok) {
      bad++;
      continue;
    }
    fills.push({
      accountId,
      brokerFillId: `rhx_${e.id}`,
      time: new Date(e.time).toISOString(),
      symbol: e.symbol,
      instrument: e.option ? "option" : "stock",
      option: e.option,
      side: e.side,
      qty: e.qty,
      price: e.price,
      multiplier: e.option ? 100 : 1,
      fee: Number.isFinite(e.fee) ? e.fee : 0,
      positionEffect: e.positionEffect,
      source: "api",
    });
  }
  return { fills, warnings: bad ? [`${bad} execution${bad === 1 ? "" : "s"} couldn't be read and ${bad === 1 ? "was" : "were"} skipped.`] : [] };
}
