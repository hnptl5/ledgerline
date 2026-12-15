import { Suspense } from "react";
import Link from "next/link";
import { Inbox, Upload } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Card, PnL, StatTile, Badge } from "@/components/ui/display";
import { Banner, EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { CalendarMonth } from "@/components/ui/calendar-month";
import { EquityChart, PnlBars } from "@/components/ui/charts";
import { getActiveAccount } from "@/lib/session";
import { listTrades, unmatchedFunding } from "@/lib/data/store";
import { computeStats, dailyResults, equityCurve, localDate } from "@/lib/domain/stats";
import { displaySymbol, displayZone, fmtDateTime } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata = { title: "Dashboard · Ledgerline" };

const RANGES = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "all", label: "All", days: Infinity },
] as const;
type RangeKey = (typeof RANGES)[number]["key"];

function RangePicker({ current }: { current: RangeKey }) {
  return (
    <nav aria-label="Date range" className="flex rounded-md border border-border bg-surface p-0.5">
      {RANGES.map((r) => (
        <Link
          key={r.key}
          href={r.key === "30d" ? "/" : `/?range=${r.key}`}
          aria-current={r.key === current ? "page" : undefined}
          className={cn(
            "rounded-sm px-3 py-1.5 text-sm",
            r.key === current ? "bg-surface-raised font-semibold text-fg" : "text-muted hover:text-fg",
          )}
        >
          {r.label}
        </Link>
      ))}
    </nav>
  );
}

const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

async function DashboardBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rangeKey = (RANGES.find((r) => r.key === sp.range)?.key ?? "30d") as RangeKey;
  const range = RANGES.find((r) => r.key === rangeKey)!;
  const { account } = await getActiveAccount();
  const [all, loose] = await Promise.all([listTrades(account.id), unmatchedFunding(account.id)]);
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
  const since =
    range.days === Infinity ? "" : localDate(new Date(Date.now() - (range.days - 1) * 86_400_000).toISOString(), zone);
  const inRange = all.filter((t) => t.closedAt && localDate(t.closedAt, zone) >= since);
  const s = computeStats(inRange);
  const days = dailyResults(inRange, zone);
  const curve = equityCurve(inRange).map((p) => ({ label: dayLabel(localDate(p.time, zone)), value: p.equity }));
  const month = today.slice(0, 7);
  const monthDays = dailyResults(all, zone).filter((d) => d.date.startsWith(month));
  const recent = all.slice(0, 6);
  const sample = all.every((t) => t.sample);
  const pf = s.profitFactor;

  return (
    <div className="flex flex-col gap-6">
      {sample && (
        <Banner tone="info" action={<Link href="/settings" className="text-sm font-semibold text-accent hover:underline">Manage</Link>}>
          You're looking at made-up sample trades. Import your own and clear these in Settings.
        </Banner>
      )}

      {loose.count > 0 && (
        <Banner tone="warning">
          {loose.count} funding payment{loose.count === 1 ? "" : "s"} ({formatMoney(loose.total, cur, { sign: true })}) didn&apos;t match any
          open trade, so {loose.count === 1 ? "it isn't" : "they aren't"} in the numbers below. This usually means the
          trade that paid it is older than the fills Ledgerline has.
        </Banner>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePicker current={rangeKey} />
        <p className="text-sm text-muted">
          {s.trades} closed trade{s.trades === 1 ? "" : "s"} · {formatMoney(s.fees, cur)} fees
          {s.funding !== 0 && <> · {formatMoney(s.funding, cur, { sign: true })} funding</>}
        </p>
      </div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Net P&L" value={<PnL amount={s.netPnl} currency={cur} size="inherit" />} hint={`Gross ${formatMoney(s.grossPnl, cur, { sign: true })}`} empty={!s.trades} />
        <StatTile
          label="Win rate"
          value={s.winRate != null ? `${(s.winRate * 100).toFixed(1)}%` : undefined}
          hint={`${s.wins} won · ${s.losses} lost`}
          empty={s.winRate == null}
        />
        <StatTile
          label="Profit factor"
          value={pf != null ? pf.toFixed(2) : s.wins ? "No losses" : undefined}
          hint="Gross wins ÷ gross losses"
          empty={pf == null && !s.wins}
        />
        <StatTile label="Expectancy" value={s.expectancy != null ? <PnL amount={s.expectancy} currency={cur} size="inherit" /> : undefined} hint="Average per trade" empty={s.expectancy == null} />
        <StatTile
          label="Avg win / loss"
          value={
            s.avgWin != null || s.avgLoss != null ? (
              <span className="flex flex-wrap gap-x-1">
                <PnL amount={s.avgWin ?? 0} currency={cur} size="inherit" />
                <span className="text-subtle">/</span>
                <PnL amount={s.avgLoss ?? 0} currency={cur} size="inherit" />
              </span>
            ) : undefined
          }
          empty={s.avgWin == null && s.avgLoss == null}
        />
        <StatTile label="Max drawdown" value={<PnL amount={s.maxDrawdown} currency={cur} size="inherit" showSign />} hint="Worst dip from a peak" empty={!s.trades} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg text-fg">Equity curve</h2>
            <span className="text-xs text-subtle">Cumulative net P&L, by trade</span>
          </div>
          <EquityChart points={curve} currency={cur} label={`Equity curve for ${account.name}, ${range.label}`} />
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

      <Card className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg text-fg">Daily P&L</h2>
          <span className="text-xs text-subtle">Net, by the day trades closed</span>
        </div>
        <PnlBars points={days.map((d) => ({ label: dayLabel(d.date), value: d.pnl }))} currency={cur} label={`Daily net P&L, ${range.label}`} />
      </Card>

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
