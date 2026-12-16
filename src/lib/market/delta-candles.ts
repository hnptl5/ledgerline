import { cacheLife } from "next/cache";
import { toCandles, type Candle, type Resolution } from "./candles.ts";

const BASE = "https://api.india.delta.exchange";

/**
 * Delta India's public candles (no key; sends only the symbol and window).
 * A finished window never changes, so it is cached for days; one that reaches
 * up to now refreshes every minute.
 */
export async function deltaCandles(symbol: string, resolution: Resolution, start: number, end: number, rate: number): Promise<Candle[]> {
  "use cache";
  if (end * 1000 < Date.now() - 10 * 60 * 1000) cacheLife("weeks");
  else cacheLife("minutes");
  if (!/^[A-Z0-9_-]{2,40}$/.test(symbol)) return [];
  const q = new URLSearchParams({ resolution, symbol, start: String(start), end: String(end) });
  const res = await fetch(`${BASE}/v2/history/candles?${q}`, { headers: { Accept: "application/json", "User-Agent": "ledgerline-journal" } });
  if (!res.ok) throw new Error(`candles ${res.status}`);
  const body = (await res.json()) as { success?: boolean; result?: Parameters<typeof toCandles>[0] };
  if (!body.success || !Array.isArray(body.result)) throw new Error("candles: unexpected reply");
  return toCandles(body.result, rate);
}
