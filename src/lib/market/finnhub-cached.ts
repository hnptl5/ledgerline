/*
 * Finnhub answers cached by Next.js across requests and servers. A failed
 * answer throws inside the cache, so it isn't kept, and the caller gets null.
 */
import { cacheLife } from "next/cache";
import { addDays, finnhubGet, parseEarnings, parseMarketStatus, parseNews, parseProfile, todayNY, type Earnings, type MarketStatus, type NewsItem, type Profile } from "./finnhub";

class NoAnswer extends Error {}
const orNull = async <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

async function cachedMarketStatus(): Promise<MarketStatus> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });
  const s = parseMarketStatus(await finnhubGet("/stock/market-status", { exchange: "US" }));
  if (!s) throw new NoAnswer();
  return s;
}

async function cachedEarnings(symbol: string, today: string): Promise<Earnings | { none: true }> {
  "use cache";
  cacheLife("hours");
  const raw = await finnhubGet("/calendar/earnings", { from: today, to: addDays(today, 30), symbol });
  if (raw == null) throw new NoAnswer();
  return parseEarnings(raw, symbol, today) ?? { none: true };
}

async function cachedProfile(symbol: string): Promise<Profile> {
  "use cache";
  cacheLife("weeks");
  const p = parseProfile(await finnhubGet("/stock/profile2", { symbol }));
  if (!p) throw new NoAnswer();
  return p;
}

async function cachedNews(symbol: string, from: string, to: string): Promise<NewsItem[]> {
  "use cache";
  cacheLife("hours");
  const raw = await finnhubGet("/company-news", { symbol, from, to });
  if (raw == null) throw new NoAnswer();
  return parseNews(raw);
}

export const marketStatus = () => orNull(cachedMarketStatus());
export async function nextEarnings(symbol: string): Promise<Earnings | null> {
  const e = await orNull(cachedEarnings(symbol, todayNY()));
  return e && "date" in e ? e : null;
}
export const companyProfile = (symbol: string) => orNull(cachedProfile(symbol));
export const companyNews = (symbol: string, from: string, to: string) => orNull(cachedNews(symbol, from, to));
