"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight, Target, TriangleAlert } from "lucide-react";
import { Card, PnL } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { usePref } from "@/lib/use-pref";
import { fmtPrice } from "@/lib/display";
import { ago, liveR, plannedR, planState, runningPnl } from "@/lib/domain/live";
import type { Currency } from "@/lib/format";
import { useDeltaPrices, useStockPrices } from "@/lib/market/use-delta-prices";
import { addDays, earningsLabel, todayNY, type Earnings, type Profile } from "@/lib/market/finnhub";

type StockInfo = Record<string, { profile: Profile | null; earnings: Earnings | null }>;

/** Company names and next earnings dates, asked once per set of symbols. */
function useStockInfo(symbols: string[]): StockInfo {
  const list = [...new Set(symbols)].sort().join(",");
  const [info, setInfo] = useState<{ list: string; info: StockInfo }>({ list: "", info: {} });
  useEffect(() => {
    if (!list) return;
    let gone = false;
    fetch(`/api/stock-info?symbols=${encodeURIComponent(list)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { info?: StockInfo } | null) => {
        if (!gone && b?.info) setInfo({ list, info: b.info });
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [list]);
  return info.list === list ? info.info : {};
}

type SortKey = "symbol" | "qty" | "entry" | "now" | "pnl" | "net" | "pct" | "r";
const OPEN_KEY = "ll-positions-open";

/** Reports within two weeks get a warning mark. */
const SOON_DAYS = 14;

export interface OpenRow {
  id: string;
  label: string;
  symbol: string;
  side: "long" | "short";
  openQty: number;
  /** The largest the position got; more than openQty after a partial exit. */
  maxQty: number;
  openCash: number;
  /** Fees (−) and funding (±) already booked on this open trade: its net P&L so far. */
  paid?: number;
  multiplier: number;
  avgEntry: number;
  /** A stock (not an option): stock prices cover only these. */
  stock?: boolean;
  /** The plan from the trade's journal. */
  stop?: number;
  target?: number;
}

/**
 * Open trades with running P&L from a live price: Delta's mark price, or the
 * latest US stock price. Which positions are open comes from the last sync or
 * import, so the card says how old that is.
 */
export function OpenPositions({
  rows,
  currency,
  feed,
  rate,
  syncedAt,
  syncFailed,
}: {
  rows: OpenRow[];
  currency: Currency;
  /** Where live prices come from; null when this broker has none here. */
  feed: "delta" | "stocks" | null;
  /** Delta USD → account currency. */
  rate: number;
  syncedAt?: string;
  syncFailed?: boolean;
}) {
  // Closed to one summary line by default; the choice is kept in this browser.
  const [openPref, setOpenPref] = usePref(OPEN_KEY, "0");
  const open = openPref === "1";
  const toggle = () => setOpenPref(open ? "0" : "1");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "pnl", dir: -1 });
  const symbols = rows.map((r) => r.symbol);
  const delta = useDeltaPrices(feed === "delta" ? symbols : [], rate);
  const stocks = useStockPrices(feed === "stocks" ? rows.filter((r) => r.stock).map((r) => r.symbol) : []);
  const { prices, failed, notConfigured } = feed === "stocks" ? stocks : delta;
  const live = feed != null && !notConfigured;
  const market = feed === "stocks" ? stocks.market : undefined;
  const info = useStockInfo(feed === "stocks" && live ? rows.filter((r) => r.stock).map((r) => r.symbol) : []);
  const soon = addDays(todayNY(), SOON_DAYS);
  // Re-render "synced N min ago" every half minute.
  const [, setNow] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const pnls = rows.map((r) => (prices[r.symbol] ? runningPnl(r, prices[r.symbol].price) : null));
  const known = pnls.filter((p): p is number => p != null);
  const status = !live
    ? null
    : failed
      ? "Live prices unavailable"
      : market && !market.isOpen
        ? market.holiday
          ? `Market closed (${market.holiday})`
          : "Market closed · last price"
        : known.length
          ? market?.session && market.session !== "regular"
            ? `Live · ${market.session}`
            : "Live"
          : "Connecting…";

  const pct = (r: OpenRow, pnl: number | null) => {
    // Running P&L covers the whole trade (partial exits included), so measure it against everything put in.
    const cost = Math.max(r.maxQty, r.openQty) * r.avgEntry * (r.multiplier || 1);
    return pnl != null && cost > 0 ? pnl / cost : null;
  };
  // P&L after the fees and funding already booked; the exit fee comes when the trade closes.
  const afterFees = (r: OpenRow, pnl: number | null) => (pnl == null ? null : Math.round((pnl + (r.paid ?? 0)) * 100) / 100);
  const hasFees = rows.some((r) => (r.paid ?? 0) !== 0);
  const items = rows.map((r, i) => {
    const about = info[r.symbol];
    return {
      r,
      pnl: pnls[i],
      net: afterFees(r, pnls[i]),
      pct: pct(r, afterFees(r, pnls[i])),
      now: prices[r.symbol]?.price,
      earnings: about?.earnings && about.earnings.date <= soon ? about.earnings : null,
      name: about?.profile?.name,
      state: planState(afterFees(r, pnls[i]), r.stop, r.target),
      planR: plannedR(r.stop, r.target),
      nowR: liveR(afterFees(r, pnls[i]), r.stop),
    };
  });
  const withPnl = items.filter((x) => x.pnl != null);
  const best = withPnl.length > 1 ? withPnl.reduce((a, b) => (b.net! > a.net! ? b : a)) : null;
  const worst = withPnl.length > 1 ? withPnl.reduce((a, b) => (b.net! < a.net! ? b : a)) : null;
  const sum = withPnl.reduce((a, x) => a + x.pnl!, 0);
  const sumNet = withPnl.reduce((a, x) => a + x.net!, 0);
  const sorted = [...items].sort((a, b) => {
    const k = (x: (typeof items)[number]): number | string =>
      sort.key === "symbol" ? x.r.label : sort.key === "qty" ? x.r.openQty : sort.key === "entry" ? x.r.avgEntry : sort.key === "now" ? (x.now ?? -Infinity) : sort.key === "pct" ? (x.pct ?? -Infinity) : sort.key === "r" ? (x.nowR ?? -Infinity) : sort.key === "net" ? (x.net ?? -Infinity) : (x.pnl ?? -Infinity);
    const A = k(a), B = k(b);
    return (A > B ? 1 : A < B ? -1 : 0) * sort.dir;
  });
  const head = (key: SortKey, label: string, right = true) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir > 0 ? "ascending" : "descending") : "none"} className={cn("px-3 py-2 font-medium", right && "text-right")}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir > 0 ? -1 : 1) : key === "symbol" ? 1 : -1 }))} className="hover:text-fg">
        {label}
        {sort.key === key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );
  const pastStop = items.filter((x) => x.state === "past-stop").length;
  const atTarget = items.filter((x) => x.state === "at-target").length;
  const fmtR = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}R`;
  const money = (n: number) => <PnL amount={n} currency={currency} />;
  const isLive = status === "Live" || status?.startsWith("Live ·");

  return (
    <Card className="p-0 md:p-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="open-positions-table"
        className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-left text-sm hover:bg-surface-raised md:px-5"
      >
        <span className="flex items-center gap-2 font-semibold text-fg">
          <ChevronRight aria-hidden className={cn("size-4 text-muted transition-transform", open && "rotate-90")} />
          {rows.length} open position{rows.length === 1 ? "" : "s"}
        </span>
        {withPnl.length > 0 && (
          <span className="flex items-baseline gap-1.5 text-muted">
            Total {money(sum)}
            {hasFees && <>· after fees {money(Math.round(sumNet * 100) / 100)}</>}
            {withPnl.length < rows.length && <span className="text-xs text-subtle">({withPnl.length} of {rows.length} priced)</span>}
          </span>
        )}
        {best && worst && best !== worst && (
          <>
            <span className="flex items-baseline gap-1.5 text-muted">Best {best.r.label} {money(best.net!)}</span>
            <span className="flex items-baseline gap-1.5 text-muted">Worst {worst.r.label} {money(worst.net!)}</span>
          </>
        )}
        {pastStop > 0 && (
          <span className="inline-flex items-center gap-1 rounded-sm bg-loss-soft px-1.5 py-0.5 text-xs font-medium text-loss">
            <TriangleAlert aria-hidden className="size-3.5" /> {pastStop} past stop
          </span>
        )}
        {atTarget > 0 && (
          <span className="inline-flex items-center gap-1 rounded-sm bg-profit-soft px-1.5 py-0.5 text-xs font-medium text-profit">
            <Target aria-hidden className="size-3.5" /> {atTarget} at target
          </span>
        )}
        {items.some((x) => x.earnings) && (
          <span className="inline-flex items-center gap-1 text-xs text-warning">
            <TriangleAlert aria-hidden className="size-3.5" /> Earnings soon
          </span>
        )}
        {status && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            {isLive && <span aria-hidden className="size-2 rounded-pill bg-profit motion-safe:animate-pulse" />}
            {status}
          </span>
        )}
      </button>

      {open && (
        <div id="open-positions-table" className="border-t border-border">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[58rem] text-sm">
              <caption className="sr-only">Open positions with running P&amp;L. Select a column to sort.</caption>
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-border">
                  {head("symbol", "Symbol", false)}
                  {head("qty", "Qty")}
                  {head("entry", "Entry")}
                  {head("now", "Now")}
                  {head("pnl", hasFees ? "P&L before fees" : "P&L")}
                  {hasFees && head("net", "After fees")}
                  {head("pct", "P&L %")}
                  <th scope="col" className="px-3 py-2 text-right font-medium">Stop (risk)</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Target</th>
                  {head("r", "R now / plan")}
                </tr>
              </thead>
              <tbody>
                {sorted.map((x) => (
                  <tr key={x.r.id} className="border-b border-border last:border-0 hover:bg-surface-raised">
                    <th scope="row" className="max-w-56 px-3 py-1.5 text-left font-normal">
                      <Link href={`/trades/${x.r.id}`} className="inline-flex max-w-full items-center gap-1.5 font-semibold text-fg hover:text-accent" title={x.name}>
                        <span className="truncate">{x.r.label}</span>
                        <span className={cn("text-xs font-medium", x.r.side === "long" ? "text-accent" : "text-muted")}>{x.r.side === "long" ? "L" : "S"}</span>
                        <span className="sr-only">{x.r.side === "long" ? "long" : "short"}</span>
                      </Link>
                      {x.earnings && (
                        <span className="ml-1.5 inline-flex align-middle text-warning" title={earningsLabel(x.earnings)}>
                          <TriangleAlert aria-hidden className="size-3.5" />
                          <span className="sr-only">{earningsLabel(x.earnings)}</span>
                        </span>
                      )}
                    </th>
                    <td className="px-3 py-1.5 text-right num">
                      {x.r.openQty}
                      {x.r.maxQty > x.r.openQty + 1e-9 && <span className="block text-xs text-subtle">of {x.r.maxQty} · part sold</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right num">{fmtPrice(x.r.avgEntry, currency)}</td>
                    <td className="px-3 py-1.5 text-right num">{x.now != null ? fmtPrice(x.now, currency) : <span className="text-subtle">—</span>}</td>
                    <td className="px-3 py-1.5 text-right">
                      {x.pnl != null ? (
                        money(x.pnl)
                      ) : (
                        <span className="text-xs text-subtle">{!live || (feed === "stocks" && !x.r.stock) ? "No live price" : failed ? "No price" : "…"}</span>
                      )}
                    </td>
                    {hasFees && (
                      <td className="px-3 py-1.5 text-right" title={x.r.paid ? `Fees and funding so far: ${fmtPrice(x.r.paid, currency)}` : undefined}>
                        {x.net != null ? money(x.net) : <span className="text-subtle">—</span>}
                      </td>
                    )}
                    <td className={cn("px-3 py-1.5 text-right num", x.pct == null ? "text-subtle" : x.pct >= 0 ? "text-profit" : "text-loss")}>
                      {x.pct == null ? "—" : `${x.pct >= 0 ? "+" : "−"}${Math.abs(x.pct * 100).toFixed(1)}%`}
                    </td>
                    <td className="px-3 py-1.5 text-right num">
                      {x.r.stop == null ? (
                        <span className="text-subtle">—</span>
                      ) : x.state === "past-stop" ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-loss">
                          <TriangleAlert aria-hidden className="size-3.5" />
                          −{fmtPrice(x.r.stop, currency)}
                          <span className="sr-only">, the loss has passed the planned stop</span>
                        </span>
                      ) : (
                        <>−{fmtPrice(x.r.stop, currency)}</>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right num">
                      {x.r.target == null ? (
                        <span className="text-subtle">—</span>
                      ) : x.state === "at-target" ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-profit">
                          <Target aria-hidden className="size-3.5" />
                          +{fmtPrice(x.r.target, currency)}
                          <span className="sr-only">, the profit has reached the target</span>
                        </span>
                      ) : (
                        <>+{fmtPrice(x.r.target, currency)}</>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right num">
                      {x.nowR == null && x.planR == null ? (
                        <span className="text-subtle">—</span>
                      ) : (
                        <>
                          <span className={cn(x.nowR == null ? "text-subtle" : x.nowR >= 0 ? "text-profit" : "text-loss")}>{x.nowR == null ? "—" : fmtR(x.nowR)}</span>
                          <span className="text-subtle"> / {x.planR == null ? "—" : fmtR(x.planR)}</span>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-border px-4 pt-2.5 text-xs text-subtle md:px-5">
            Stop and target are the money you planned to risk and to make, from each trade&apos;s plan on its trade page. The stop turns red once the loss
            reaches it; the target turns green once the profit does. P&L covers the whole
            trade, including any part already sold. After fees takes off the fees and funding booked so far (the exit fee comes when you close); P&L %, R,
            stop and target use it, and P&L % is measured against everything you put in. R now is that P&L ÷ your planned risk; R plan is target ÷ stop.
          </p>
          <p className="px-4 pb-2.5 pt-1 text-xs text-subtle md:px-5">
            {feed === "delta" ? (
              <>
                Prices are Delta&apos;s mark price{currency === "INR" ? ", in ₹ at ×85" : ""}. Positions as of the last sync
                {syncFailed ? " (the last one failed, so this may be out of date)" : syncedAt ? ` (${ago(syncedAt)})` : ""}
                {" · "}
                <Link href="/import" className="text-accent hover:underline">
                  Sync status
                </Link>
              </>
            ) : notConfigured ? (
              <>Live stock prices aren&apos;t set up yet: they need a free Finnhub API key added on the server (FINNHUB_API_KEY). Positions as of your last import.</>
            ) : feed === "stocks" ? (
              <>Prices are the latest US stock price (Finnhub, every 15 s while this page is open). ⚠ beside a symbol marks earnings within two weeks. Positions as of your last import.</>
            ) : (
              <>Open positions from your imports.</>
            )}
          </p>
        </div>
      )}
    </Card>
  );
}
