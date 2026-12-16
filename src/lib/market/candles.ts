/*
 * Candles for a trade's chart. Pure helpers here; the fetch lives in
 * delta-candles.ts so it can be cached.
 */

export interface Candle {
  t: number; // bar open, ms since epoch
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** Resolutions Delta serves, in seconds. */
export const RESOLUTIONS = [
  ["1m", 60],
  ["3m", 180],
  ["5m", 300],
  ["15m", 900],
  ["30m", 1800],
  ["1h", 3600],
  ["2h", 7200],
  ["4h", 14400],
  ["6h", 21600],
  ["1d", 86400],
] as const;
export type Resolution = (typeof RESOLUTIONS)[number][0];

/** Bars the trade itself should span at most, and context shown each side. */
const TRADE_BARS = 90;
const SIDE_BARS = 30;

/**
 * The bar size and time window for a trade: the smallest resolution that fits
 * the trade in ~90 bars, plus context either side, never past `now`.
 */
export function chartWindow(openedMs: number, closedMs: number | undefined, nowMs: number) {
  const endMs = closedMs ?? nowMs;
  const span = Math.max(0, endMs - openedMs) / 1000;
  const [res, sec] = RESOLUTIONS.find(([, s]) => span / s <= TRADE_BARS) ?? RESOLUTIONS[RESOLUTIONS.length - 1];
  const pad = Math.max(SIDE_BARS * sec, span * 0.5);
  const floor = (ms: number) => Math.floor(ms / 1000 / sec) * sec;
  const start = floor(openedMs - pad * 1000);
  const end = Math.min(Math.ceil((endMs / 1000 + pad) / sec) * sec, Math.floor(nowMs / 1000));
  return { resolution: res as Resolution, seconds: sec, start, end };
}

type RawCandle = { time: number; open: number; high: number; low: number; close: number; volume?: number };

/** Delta's rows (newest first, seconds, USD) → oldest-first candles in the account's currency. */
export function toCandles(rows: RawCandle[], rate: number): Candle[] {
  const r = (n: number) => Math.round(n * rate * 1e8) / 1e8;
  return rows
    .filter((x) => [x.time, x.open, x.high, x.low, x.close].every(Number.isFinite))
    .map((x) => ({ t: x.time * 1000, o: r(x.open), h: r(x.high), l: r(x.low), c: r(x.close), v: x.volume ?? 0 }))
    .sort((a, b) => a.t - b.t);
}

/** The bar a moment falls in (for placing fill markers). -1 if outside. */
export function barIndex(candles: Candle[], ms: number, seconds: number): number {
  let lo = 0, hi = candles.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].t + seconds * 1000 <= ms) lo = mid + 1;
    else if (candles[mid].t > ms) hi = mid - 1;
    else return mid;
  }
  return -1;
}
