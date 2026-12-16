/*
 * Latest US stock prices from Finnhub (free plan), server side only: the key
 * stays in FINNHUB_API_KEY and is sent as a header, never in a URL or to the
 * browser. Each symbol is cached for a few seconds so every open tab shares
 * one request, well under the free plan's per-minute limit.
 */
export const STOCK_SYMBOL_RE = /^[A-Z][A-Z0-9.]{0,9}$/;
export const MAX_SYMBOLS = 20;
const FRESH_MS = 10_000;

const cache = new Map<string, { price: number; at: number; fetched: number }>();

export function stockQuotesConfigured(): boolean {
  return !!process.env.FINNHUB_API_KEY;
}

/** Valid, de-duplicated, upper-case symbols from "A,b,C", at most MAX_SYMBOLS. */
export function parseSymbols(list: string | null): string[] {
  const out = new Set<string>();
  for (const s of (list ?? "").split(",")) {
    const t = s.trim().toUpperCase();
    if (STOCK_SYMBOL_RE.test(t)) out.add(t);
    if (out.size >= MAX_SYMBOLS) break;
  }
  return [...out];
}

export async function stockQuotes(
  symbols: string[],
  opts: { fetch?: typeof fetch; now?: number; key?: string } = {},
): Promise<Record<string, { price: number; at: number }>> {
  const key = opts.key ?? process.env.FINNHUB_API_KEY;
  if (!key) return {};
  const f = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now();
  const out: Record<string, { price: number; at: number }> = {};
  await Promise.all(
    symbols.map(async (s) => {
      const hit = cache.get(s);
      if (hit && now - hit.fetched < FRESH_MS) {
        out[s] = { price: hit.price, at: hit.at };
        return;
      }
      try {
        const res = await f(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(s)}`, {
          headers: { "X-Finnhub-Token": key },
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return;
        const q = (await res.json()) as { c?: number; t?: number };
        if (typeof q.c === "number" && q.c > 0) {
          const v = { price: q.c, at: (q.t ?? now / 1000) * 1000 };
          cache.set(s, { ...v, fetched: now });
          out[s] = v;
        }
      } catch {}
    }),
  );
  return out;
}

/** For tests. */
export function clearQuoteCache() {
  cache.clear();
}
