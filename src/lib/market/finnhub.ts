/*
 * Finnhub (free plan) beyond prices: market status, upcoming earnings, company
 * profile and company news. Server side only; the key goes in a header. Every
 * answer is checked and trimmed here, so a change on Finnhub's side or a
 * feature their free plan drops just makes that piece disappear.
 */
const BASE = "https://finnhub.io/api/v1";

export interface MarketStatus {
  isOpen: boolean;
  /** "pre-market" | "regular" | "post-market" | null */
  session: string | null;
  holiday: string | null;
}
export interface Earnings {
  date: string; // YYYY-MM-DD
  /** "bmo" before open, "amc" after close, "dmh" during market hours, or "" */
  hour: string;
}
export interface Profile {
  name: string;
  industry: string;
}
export interface NewsItem {
  headline: string;
  source: string;
  url: string;
  at: number; // ms
}

type Fetch = typeof fetch;

/** GET a Finnhub endpoint; null on no key, a refusal (free plan, limit) or junk. */
export async function finnhubGet(path: string, params: Record<string, string>, opts: { fetch?: Fetch; key?: string } = {}): Promise<unknown> {
  const key = opts.key ?? process.env.FINNHUB_API_KEY;
  if (!key) return null;
  try {
    const res = await (opts.fetch ?? fetch)(`${BASE}${path}?${new URLSearchParams(params)}`, {
      headers: { "X-Finnhub-Token": key },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");

export function parseMarketStatus(raw: unknown): MarketStatus | null {
  const r = raw as { isOpen?: unknown; session?: unknown; holiday?: unknown } | null;
  if (!r || typeof r.isOpen !== "boolean") return null;
  return { isOpen: r.isOpen, session: str(r.session, 20) || null, holiday: str(r.holiday, 80) || null };
}

/** The next report for `symbol` on or after `today`. */
export function parseEarnings(raw: unknown, symbol: string, today: string): Earnings | null {
  const list = (raw as { earningsCalendar?: unknown } | null)?.earningsCalendar;
  if (!Array.isArray(list)) return null;
  const next = list
    .map((e) => e as { symbol?: unknown; date?: unknown; hour?: unknown })
    .filter((e) => e.symbol === symbol && typeof e.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date >= today)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
  return next ? { date: next.date as string, hour: ["bmo", "amc", "dmh"].includes(String(next.hour)) ? String(next.hour) : "" } : null;
}

export function parseProfile(raw: unknown): Profile | null {
  const r = raw as { name?: unknown; finnhubIndustry?: unknown } | null;
  const name = str(r?.name, 120);
  return name ? { name, industry: str(r?.finnhubIndustry, 60) || "Other" } : null;
}

/** Newest first, https links only, at most `max`. */
export function parseNews(raw: unknown, max = 6): NewsItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  for (const n of raw as { headline?: unknown; source?: unknown; url?: unknown; datetime?: unknown }[]) {
    const headline = str(n.headline, 240).trim();
    const url = str(n.url, 1000);
    if (!headline || !/^https:\/\//.test(url) || typeof n.datetime !== "number" || seen.has(headline)) continue;
    seen.add(headline);
    out.push({ headline, source: str(n.source, 60), url, at: n.datetime * 1000 });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, max);
}

export function earningsLabel(e: Earnings): string {
  const day = new Date(`${e.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const when = e.hour === "bmo" ? " before the open" : e.hour === "amc" ? " after the close" : e.hour === "dmh" ? " during the day" : "";
  return `Earnings ${day}${when}`;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => isoDay(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000);
export const todayNY = (now = Date.now()) => new Date(now).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
