import type { BrokerAccount, Trade } from "./domain/types";
import { formatInZone } from "./domain/time";

/** Zone to show times in: US options in New York time, everything else in the account's zone. */
export function displayZone(account: BrokerAccount): string {
  if (account.displayZone) return account.displayZone;
  return account.connector === "schwab" || account.connector === "tos_csv" ? "America/New_York" : account.timeZone;
}

export function zoneLabel(zone: string): string {
  return zone === "America/New_York" ? "ET" : zone === "Asia/Kolkata" ? "IST" : zone === "America/Chicago" ? "CT" : zone.replace(/^.*\//, "").replace(/_/g, " ");
}

export function fmtDateTime(iso: string, zone: string): string {
  return formatInZone(iso, zone, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

export function fmtDate(iso: string, zone: string): string {
  return formatInZone(iso, zone, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function fmtTime(iso: string, zone: string): string {
  return formatInZone(iso, zone, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

/** "SPY 2026-12-12 731 C" → "SPY 12 Dec 731 C" */
export function displaySymbol(t: Pick<Trade, "symbol" | "option">): string {
  if (!t.option) return t.symbol;
  const d = new Date(`${t.option.expiry}T12:00:00Z`);
  const exp = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${t.option.underlying} ${exp} ${t.option.strike} ${t.option.right === "call" ? "C" : "P"}`;
}

export function holdTime(t: Pick<Trade, "openedAt" | "closedAt">): string {
  if (!t.closedAt) return "Open";
  const s = Math.round((Date.parse(t.closedAt) - Date.parse(t.openedAt)) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.round(h / 24)}d`;
}

export function fmtPrice(n: number | undefined, currency: "INR" | "USD"): string {
  if (n == null) return "—";
  const decimals = n >= 1000 ? 1 : n >= 10 ? 2 : 2;
  return n.toLocaleString(currency === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: n < 10 ? 4 : decimals });
}
