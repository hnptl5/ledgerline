"use client";

import { useCallback, useSyncExternalStore } from "react";

const BASE = "https://api.india.delta.exchange";
const EVERY_MS = { delta: 3000, stocks: 15_000 };
const SYMBOL_RE = { delta: /^[A-Z0-9_-]{2,40}$/, stocks: /^[A-Z][A-Z0-9.]{0,9}$/ };
type Source = keyof typeof EVERY_MS;

export interface LivePrice {
  /** Mark price in the account's currency (Delta's USD × rate). */
  price: number;
  /** When Delta stamped it, ms. */
  at: number;
}

interface Snapshot {
  prices: Record<string, LivePrice>;
  failed: boolean;
  /** Stock prices need a FINNHUB_API_KEY on the server. */
  notConfigured?: boolean;
  /** US market open or closed, with stock prices. */
  market?: { isOpen: boolean; session: string | null; holiday: string | null } | null;
}

/** One polling loop per symbol set, shared by every component that asks for it. */
interface Feed {
  snap: Snapshot;
  subs: Set<() => void>;
  stop?: () => void;
}
const feeds = new Map<string, Feed>();
const EMPTY: Snapshot = { prices: {}, failed: false };

function startFeed(key: string, feed: Feed) {
  const [source, rateText, list] = key.split("|") as [Source, string, string];
  const every = EVERY_MS[source];
  const rate = Number(rateText);
  const symbols = list.split(",");
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let misses = 0;
  const publish = (snap: Snapshot) => {
    feed.snap = snap;
    feed.subs.forEach((f) => f());
  };

  async function tick() {
    if (stopped) return;
    if (document.visibilityState === "visible" && source === "stocks") {
      let got: Record<string, LivePrice> = {};
      let market: Snapshot["market"];
      try {
        const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(list)}`, { cache: "no-store" });
        if (res.status === 503) {
          publish({ prices: {}, failed: false, notConfigured: true });
          stopped = true;
          return;
        }
        if (res.ok) {
          const body = (await res.json()) as { prices?: Record<string, LivePrice>; market?: Snapshot["market"] };
          got = body.prices ?? {};
          market = body.market;
        }
      } catch {}
      if (stopped) return;
      if (Object.keys(got).length) {
        misses = 0;
        publish({ prices: { ...feed.snap.prices, ...got }, failed: false, market: market ?? feed.snap.market });
      } else if (++misses === 3) publish({ ...feed.snap, failed: true });
    } else if (document.visibilityState === "visible") {
      const got: Record<string, LivePrice> = {};
      await Promise.all(
        symbols.map(async (s) => {
          try {
            const res = await fetch(`${BASE}/v2/tickers/${s}`, { cache: "no-store" });
            const body = (await res.json()) as { success?: boolean; result?: { mark_price?: string; timestamp?: number } };
            const p = Number(body.result?.mark_price);
            if (res.ok && body.success && p > 0)
              got[s] = { price: Math.round(p * rate * 1e6) / 1e6, at: Math.floor((body.result?.timestamp ?? Date.now() * 1000) / 1000) };
          } catch {}
        }),
      );
      if (stopped) return;
      if (Object.keys(got).length) {
        misses = 0;
        publish({ prices: { ...feed.snap.prices, ...got }, failed: false });
      } else if (++misses === 3) publish({ ...feed.snap, failed: true });
    }
    // Back off while Delta isn't answering.
    timer = setTimeout(tick, misses >= 3 ? every * 5 : every);
  }
  const onVisible = () => {
    if (document.visibilityState === "visible") {
      clearTimeout(timer);
      tick();
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  tick();
  feed.stop = () => {
    stopped = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

function subscribe(key: string, cb: () => void) {
  let feed = feeds.get(key);
  if (!feed) {
    feed = { snap: EMPTY, subs: new Set() };
    feeds.set(key, feed);
  }
  feed.subs.add(cb);
  if (!feed.stop) startFeed(key, feed);
  return () => {
    feed.subs.delete(cb);
    if (!feed.subs.size) {
      feed.stop?.();
      feeds.delete(key);
    }
  };
}

/**
 * Live mark prices from Delta India's public ticker, fetched by the browser
 * (Delta allows any origin; no key, only the symbol is sent). Polls every few
 * seconds while the tab is visible and pauses when it is hidden.
 */
export function useDeltaPrices(symbols: string[], rate: number): Snapshot {
  return useFeed("delta", symbols, rate);
}

/**
 * Latest US stock prices through Ledgerline's own /api/quotes (Finnhub on the
 * server, key never in the browser). Every 15 s while the tab is visible.
 */
export function useStockPrices(symbols: string[]): Snapshot {
  return useFeed("stocks", symbols, 1);
}

function useFeed(source: Source, symbols: string[], rate: number): Snapshot {
  const list = [...new Set(symbols.filter((s) => SYMBOL_RE[source].test(s)))].sort().join(",");
  const key = list && rate > 0 ? `${source}|${rate}|${list}` : "";
  // Stable per key, so React doesn't restart the feed on every render.
  const sub = useCallback((cb: () => void) => (key ? subscribe(key, cb) : () => {}), [key]);
  const get = useCallback(() => (key ? (feeds.get(key)?.snap ?? EMPTY) : EMPTY), [key]);
  return useSyncExternalStore(sub, get, () => EMPTY);
}
