import type { Trade } from "@/lib/domain/types";
import { rollup } from "@/lib/domain/reports";
import { companyProfile } from "@/lib/market/finnhub-cached";
import type { Currency } from "@/lib/format";
import { Breakdown } from "./breakdown";

/** Net P&L by the company's industry (Finnhub's grouping), for US stock and option trades. Hidden if no names come back. */
export async function BySector({ trades, currency }: { trades: Trade[]; currency: Currency }) {
  const symbols = [...new Set(trades.map((t) => t.option?.underlying ?? t.symbol))].slice(0, 40);
  const industries = new Map<string, string>();
  for (const s of symbols) {
    const p = await companyProfile(s); // one at a time: stays far under the free plan's per-minute limit
    if (p) industries.set(s, p.industry);
  }
  if (!industries.size) return null;
  const rows = rollup(trades, (t) => {
    const i = industries.get(t.option?.underlying ?? t.symbol) ?? "Unknown";
    return { key: i, label: i };
  });
  return <Breakdown title="By sector" group="Industry" rows={rows} currency={currency} note="Industry from Finnhub" />;
}
