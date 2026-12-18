import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Inbox, Upload } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Card, PnL, StatTile, Badge, statLabel, statValue } from "@/components/ui/display";
import { Banner, EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { CalendarMonth } from "@/components/ui/calendar-month";
import { EquityChart, PnlBars } from "@/components/ui/charts";
import { getActiveAccount } from "@/lib/session";
import { connection, getGoals, listTrades, unmatchedFunding } from "@/lib/data/store";
import { conversionRate } from "@/lib/brokers/delta/mapping";
import { OpenPositions } from "./open-positions";
import { checkDay } from "@/lib/domain/goals";
import { computeStats, dailyResults, equityCurve, localDate } from "@/lib/domain/stats";
import { displaySymbol, displayZone, fmtDateTime } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { RangePicker, closedInRange, pickRange } from "@/components/shell/range-picker";

export const metadata = { title: "Dashboard · Ledgerline" };

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const VIEWS = [
  { href: "/", label: "Overview" },
  { href: "/trades", label: "Trades" },
  { href: "/journal", label: "Journal" },
  { href: "/calendar", label: "Calendar" },
  { href: "/reports", label: "Reports" },
];

function StripCell({ label, value, children }: { label: string; value: ReactNode; children: ReactNode }) {
  return (
    <dl className="flex min-w-0 flex-col gap-1 bg-surface p-4 md:p-5">
      <dt className={statLabel}>{label}</dt>
      <dd className={`${statValue} text-fg`}>{value}</dd>
      <dd className="text-xs text-subtle">{children}</dd>
    </dl>
  );
}

function HeroRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border py-2.5 last:border-0">
      <dt className="whitespace-nowrap text-muted">{label}</dt>
      <dd className="num font-semibold text-fg">{value}</dd>
    </div>
  );
}

async function DashboardBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const range = pickRange(sp.range, "30d");
  const { account } = await getActiveAccount();
  const [all, loose, goals, conn] = await Promise.all([listTrades(account.id), unmatchedFunding(account.id), getGoals(account.id), connection(account.id)]);
  const cur = account.currency;
  const zone = displayZone(account);

  if (all.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Inbox}
          title={`No trades in ${account.name} yet`}
          help="Import a statement or connect the broker, and your stats, equity curve and calendar fill in here."
          action={
            <Link href="/import" className={buttonClasses()}>
              <Upload aria-hidden className="size-4" /> Import trades
            </Link>
          }
        />
      </Card>
    );
  }

  const today = localDate(new Date().toISOString(), zone);
  const inRange = closedInRange(all, range, zone);
  const s = computeStats(inRange);
  const days = dailyResults(inRange, zone);
  const curve = equityCurve(inRange).map((p) => ({ label: dayLabel(localDate(p.time, zone)), value: p.equity }));
  const month = today.slice(0, 7);
  const monthDays = dailyResults(all, zone).filter((d) => d.date.startsWith(month));
  const recent = all.slice(0, 6);
  const sample = all.every((t) => t.sample);
  const pf = s.profitFactor;
  const todayLimits = checkDay(all, today, zone, goals).checks.filter((c) => c.kind !== "dailyProfitGoal");
  const broken = todayLimits.filter((c) => c.status === "broken");
  const near = todayLimits.filter((c) => c.status === "near");
  const openNow = all.filter((t) => !t.closedAt && t.openQty && t.openCash != null && !t.sample);
  const isDelta = account.connector === "delta_india";
  const closedOn = (from: string) => all.filter((t) => t.closedAt && localDate(t.closedAt, zone) >= from);
  const todayStats = computeStats(closedOn(today));
  const weekStats = computeStats(closedInRange(all, pickRange("7d", "7d"), zone));
  const todayLabel = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const counts = new Map<string, number>();
  for (const t of inRange) counts.set(displaySymbol(t), (counts.get(displaySymbol(t)) ?? 0) + 1);
  const mostTraded = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const names = (cs: typeof todayLimits) => cs.map((c) => c.label.toLowerCase()).join(" and ");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <nav aria-label="Dashboard views" className="-mb-px flex flex-wrap gap-1">
          {VIEWS.map((v) => (
            <Link
              key={v.href}
              href={v.href}
              aria-current={v.href === "/" ? "page" : undefined}
              className={
                v.href === "/"
                  ? "border-b-2 border-accent px-3 py-2.5 text-sm font-semibold text-fg"
                  : "border-b-2 border-transparent px-3 py-2.5 text-sm text-muted hover:text-fg"
              }
            >
              {v.label}
            </Link>
          ))}
        </nav>
        <div className="pb-2">
          <RangePicker current={range.key} path="/" fallback="30d" />
        </div>
      </div>

      {sample && (
        <Banner tone="info" action={<Link href="/settings" className="text-sm font-semibold text-accent hover:underline">Manage</Link>}>
          You&apos;re looking at made-up sample trades. Import your own and clear these in Settings.
        </Banner>
      )}

      {broken.length > 0 ? (
        <Banner tone="danger" action={<Link href="/goals" className="text-sm font-semibold text-accent hover:underline">Goals</Link>}>
          Today you&apos;ve gone past your {names(broken)}. That&apos;s the limit you set for yourself.
        </Banner>
      ) : (
        near.length > 0 && (
          <Banner tone="warning" action={<Link href="/goals" className="text-sm font-semibold text-accent hover:underline">Goals</Link>}>
            You&apos;re close to today&apos;s {names(near)}.
          </Banner>
        )
      )}

      {loose.count > 0 && (
        <Banner tone="warning">
          {loose.count} funding payment{loose.count === 1 ? "" : "s"} ({formatMoney(loose.total, cur, { sign: true })}) didn&apos;t match any
          open trade, so {loose.count === 1 ? "it isn't" : "they aren't"} in the numbers below. This usually means the
          trade that paid it is older than the fills Ledgerline has.
        </Banner>
      )}

      <section aria-label="Today" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        <StripCell label={`Today, ${todayLabel}`} value={todayStats.trades ? <PnL amount={todayStats.netPnl} currency={cur} size="inherit" /> : <span className="text-subtle">—</span>}>
          {todayStats.trades ? `${todayStats.trades} closed` : "Nothing closed yet"}
        </StripCell>
        <StripCell label="Trades today" value={todayStats.trades}>
          {todayStats.wins} won · {todayStats.losses} lost
        </StripCell>
        <StripCell label="Last 7 days" value={weekStats.trades ? <PnL amount={weekStats.netPnl} currency={cur} size="inherit" /> : <span className="text-subtle">—</span>}>
          {weekStats.trades} closed trade{weekStats.trades === 1 ? "" : "s"}
        </StripCell>
        <StripCell label="Open now" value={openNow.length}>
          {openNow.length ? "Live P&L in the table below" : "No open positions"}
        </StripCell>
      </section>

      {openNow.length > 0 && (
        <OpenPositions
          rows={openNow.map((t) => ({
            id: t.id,
            label: displaySymbol(t),
            symbol: t.symbol,
            side: t.side,
            openQty: t.openQty!,
            maxQty: t.maxQty,
            paid: t.netPnl,
            openCash: t.openCash!,
            multiplier: t.multiplier || 1,
            avgEntry: t.avgEntry,
            stock: t.instrument === "stock",
            stop: t.journal.plannedStop,
            target: t.journal.plannedTarget,
          }))}
          currency={cur}
          feed={isDelta ? "delta" : cur === "USD" ? "stocks" : null}
          rate={(isDelta ? conversionRate("USD", cur) : null) ?? 1}
          syncedAt={isDelta && conn.lastRun?.status === "ok" ? conn.lastRun.finishedAt : undefined}
          syncFailed={isDelta && conn.lastRun?.status === "error"}
        />
      )}

      <Card role="region" aria-label="Equity" className="grid overflow-hidden p-0 md:p-0 lg:grid-cols-[minmax(16rem,1fr)_2.4fr]">
        <div className="relative flex flex-col gap-5 border-b border-border p-5 lg:border-b-0 lg:border-r">
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,color-mix(in_oklab,var(--ll-color-accent)_22%,transparent),transparent_70%)]" />
          <div className="relative flex flex-col gap-1">
            <span className={statLabel}>Net P&L · {range.label}</span>
            {s.trades ? (
              <PnL amount={s.netPnl} currency={cur} size="inherit" className="text-display font-bold" />
            ) : (
              <span className="text-display font-bold text-subtle" title="No closed trades in this range">—</span>
            )}
            <span className="text-sm text-muted">
              Gross {formatMoney(s.grossPnl, cur, { sign: true })} · {formatMoney(s.fees, cur)} fees
              {s.funding !== 0 && <> · {formatMoney(s.funding, cur, { sign: true })} funding</>}
            </span>
          </div>
          <dl className="relative flex flex-col text-sm">
            <HeroRow label="Closed trades" value={s.trades} />
            <HeroRow label="Win rate" value={s.winRate != null ? `${(s.winRate * 100).toFixed(1)}%` : "—"} />
            <HeroRow label="Most traded" value={mostTraded ?? "—"} />
            <HeroRow label="Best · worst" value={
              s.bestTrade != null && s.worstTrade != null ? (
                <span className="flex flex-wrap justify-end gap-x-1">
                  <PnL amount={s.bestTrade} currency={cur} size="inherit" />
                  <span className="text-subtle">/</span>
                  <PnL amount={s.worstTrade} currency={cur} size="inherit" />
                </span>
              ) : "—"
            } />
          </dl>
        </div>
        <div className="flex min-w-0 flex-col gap-3 p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg text-fg">Equity</h2>
            <span className="text-xs text-subtle">Cumulative net P&L, by trade</span>
          </div>
          <EquityChart points={curve} currency={cur} label={`Equity curve for ${account.name}, ${range.label}`} />
        </div>
      </Card>

      <section aria-labelledby="perf-h" className="flex flex-col gap-3">
        <h2 id="perf-h" className="text-lg text-fg">Performance</h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatTile
            label="Win rate"
            value={s.winRate != null ? `${(s.winRate * 100).toFixed(1)}%` : undefined}
            hint={`${s.wins} won · ${s.losses} lost`}
            empty={s.winRate == null}
          />
          <StatTile
            label="Profit factor"
            value={pf != null ? pf.toFixed(2) : s.wins ? "No losses" : undefined}
            hint={
              s.avgWin != null || s.avgLoss != null ? (
                <>Average win {formatMoney(s.avgWin ?? 0, cur)} vs loss {formatMoney(Math.abs(s.avgLoss ?? 0), cur)}</>
              ) : "Gross wins ÷ gross losses"
            }
            empty={pf == null && !s.wins}
          />
          <StatTile label="Expectancy" value={s.expectancy != null ? <PnL amount={s.expectancy} currency={cur} size="inherit" /> : undefined} hint="Average per trade, after costs" empty={s.expectancy == null} />
          <StatTile label="Max drawdown" value={<PnL amount={s.maxDrawdown} currency={cur} size="inherit" showSign />} hint="Worst dip from a peak" empty={!s.trades} />
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg text-fg">Daily P&L</h2>
            <span className="text-xs text-subtle">Net, by the day trades closed</span>
          </div>
          <PnlBars points={days.map((d) => ({ label: dayLabel(d.date), value: d.pnl }))} currency={cur} label={`Daily net P&L, ${range.label}`} />
        </Card>
        <Card className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg text-fg">
              {new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}
            </h2>
            <Link href="/calendar" className="text-sm text-accent hover:underline">
              Full calendar
            </Link>
          </div>
          <CalendarMonth month={month} days={monthDays} currency={cur} today={today} compact />
        </Card>
      </div>

      <Card className="flex flex-col gap-1 p-0 md:p-0">
        <div className="flex items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
          <h2 className="text-lg text-fg">Recent trades</h2>
          <Link href="/trades" className="text-sm text-accent hover:underline">
            All trades
          </Link>
        </div>
        <ul>
          {recent.map((t) => (
            <li key={t.id} className="border-t border-border first:border-0">
              <Link href={`/trades/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-fg">{displaySymbol(t)}</span>
                  <span className="text-xs text-muted num">
                    {fmtDateTime(t.openedAt, zone)} · <span className="capitalize">{t.side}</span>
                  </span>
                </span>
                {t.closedAt ? <PnL amount={t.netPnl} currency={cur} /> : <Badge tone="warning">Open</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Page>
      <PageHeader title="Dashboard" description="How your trading is going, at a glance." />
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <DashboardBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
