"use client";

import { useCallback, useSyncExternalStore } from "react";

const BASE = "https://api.india.delta.exchange";
const EVERY_MS = 3000;
const SYMBOL_RE = /^[A-Z0-9_-]{2,40}$/;

export interface LivePrice {
  /** Mark price in the account's currency (Delta's USD × rate). */
  price: number;
  /** When Delta stamped it, ms. */
  at: number;
}

interface Snapshot {
  prices: Record<string, LivePrice>;
  failed: boolean;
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
  const [rateText, list] = key.split("|");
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
    if (document.visibilityState === "visible") {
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
    timer = setTimeout(tick, misses >= 3 ? EVERY_MS * 5 : EVERY_MS);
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
  const list = [...new Set(symbols.filter((s) => SYMBOL_RE.test(s)))].sort().join(",");
  const key = list && rate > 0 ? `${rate}|${list}` : "";
  // Stable per key, so React doesn't restart the feed on every render.
  const sub = useCallback((cb: () => void) => (key ? subscribe(key, cb) : () => {}), [key]);
  const get = useCallback(() => (key ? (feeds.get(key)?.snap ?? EMPTY) : EMPTY), [key]);
  return useSyncExternalStore(sub, get, () => EMPTY);
}
