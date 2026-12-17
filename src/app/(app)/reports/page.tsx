import { Suspense } from "react";
import Link from "next/link";
import { GitCompareArrows, Inbox, Upload } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { RangePicker, closedInRange, pickRange } from "@/components/shell/range-picker";
import { Card, PnL, StatTile } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { getActiveAccount } from "@/lib/session";
import { listPlaybooks, listTrades } from "@/lib/data/store";
import { computeStats } from "@/lib/domain/stats";
import { byDte, byHold, byHour, byMistake, byPlaybook, byR, bySide, bySymbol, byTag, byWeekday, rSummary, streaks } from "@/lib/domain/reports";
import { RValue, pct } from "./r-value";
import { displayZone, zoneLabel } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { ownCapital } from "@/lib/domain/capital";
import { Breakdown } from "./breakdown";
import { BySector } from "./by-sector";

export const metadata = { title: "Reports · Ledgerline" };

async function ReportsBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const range = pickRange(sp.range, "all");
  const { account } = await getActiveAccount();
  const [all, playbooks] = await Promise.all([listTrades(account.id), listPlaybooks(true)]);
  const cur = account.currency;
  const zone = displayZone(account);

  if (all.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Inbox}
          title={`No trades in ${account.name} yet`}
          help="Import a statement or connect the broker, and your results are broken down here."
          action={
            <Link href="/import" className={buttonClasses()}>
              <Upload aria-hidden className="size-4" /> Import trades
            </Link>
          }
        />
      </Card>
    );
  }

  const trades = closedInRange(all, range, zone);
  const s = computeStats(trades);
  const hasOptions = trades.some((t) => t.option);
  const tagged = trades.some((t) => t.journal.tags.length);
  const zl = zoneLabel(zone);
  const r = rSummary(trades);
  const st = streaks(trades, zone);
  const capital = trades.reduce((a, t) => a + ownCapital(t), 0);
  const onMargin = trades.some((t) => t.margin != null);
  const run = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangePicker current={range.key} path="/reports" fallback="all" />
        <p className="text-sm text-muted">
          {s.trades} closed trade{s.trades === 1 ? "" : "s"}
        </p>
      </div>

      <section aria-labelledby="money-heading" className="flex flex-col gap-3">
        <h2 id="money-heading" className="text-lg text-fg">Where the money went</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Before costs" value={<PnL amount={s.grossPnl} currency={cur} size="inherit" />} hint="Gross P&L from prices alone" empty={!s.trades} />
          <StatTile
            label="Fees"
            value={<span className="num">{formatMoney(s.fees, cur)}</span>}
            hint={s.trades ? `${formatMoney(s.fees / s.trades, cur)} per trade` : undefined}
            empty={!s.trades}
          />
          <StatTile
            label="Funding"
            value={<PnL amount={s.funding} currency={cur} size="inherit" />}
            hint={account.connector === "delta_india" ? "Paid or received on perpetuals" : "Perpetual futures only"}
            empty={!s.trades}
          />
          <StatTile label="Net P&L" value={<PnL amount={s.netPnl} currency={cur} size="inherit" />} hint="After fees and funding" empty={!s.trades} />
        </div>
        {s.trades > 0 && capital > 0 && (
          <p className="text-sm text-muted">
            Capital per trade averaged <span className="text-fg num">{formatMoney(capital / s.trades, cur)}</span>, and net P&amp;L was{" "}
            <span className={`num ${s.netPnl >= 0 ? "text-profit" : "text-loss"}`}>
              {s.netPnl >= 0 ? "+" : "−"}
              {Math.abs((s.netPnl / capital) * 100).toFixed(2)}%
            </span>{" "}
            of all the capital used.{onMargin ? " Leveraged trades count the margin you put up, not the full position value." : ""}
          </p>
        )}
      </section>

      <section aria-labelledby="r-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="r-heading" className="text-lg text-fg">Results in R</h2>
          <p className="text-xs text-subtle">
            R = net P&amp;L ÷ the money you planned to risk (the stop on the trade's plan). {r.withStop} of {r.closed} trades have a planned stop.
          </p>
        </div>
        {r.withStop === 0 ? (
          <Card>
            <p className="text-sm text-muted">
              No trades in this range have a planned stop. Add one under <span className="text-fg">Plan</span> on a trade&apos;s page and its
              result shows here in R, so trades of different sizes compare fairly.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Average R" value={<RValue r={r.avgR} />} hint="Per trade with a stop" />
            <StatTile label="Total R" value={<RValue r={r.totalR} />} hint={`Over ${run(r.withStop, "trade")}`} />
            <StatTile
              label="Average win / loss"
              value={
                <span className="flex flex-wrap gap-x-2">
                  <RValue r={r.avgWinR} /> <span className="text-subtle">/</span> <RValue r={r.avgLossR} />
                </span>
              }
              hint="In R"
            />
            <StatTile
              label="Lost more than planned"
              value={<span className="num">{r.pastStop}</span>}
              hint={`Losses past −1R, of ${run(r.withStop, "trade")}`}
            />
          </div>
        )}
      </section>

      <section aria-labelledby="streaks-heading" className="flex flex-col gap-3">
        <h2 id="streaks-heading" className="text-lg text-fg">Streaks</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile
            label="Longest winning run"
            value={<span className="num">{run(st.longestWin, "trade")}</span>}
            hint={`${run(st.longestGreenDays, "green day")} in a row`}
            empty={!s.trades}
          />
          <StatTile
            label="Longest losing run"
            value={<span className="num">{run(st.longestLoss, "trade")}</span>}
            hint={`${run(st.longestRedDays, "red day")} in a row`}
            empty={!s.trades}
          />
          <StatTile
            label="Trade after a loss"
            value={st.afterLoss.avgNet == null ? <span className="text-subtle">—</span> : <PnL amount={st.afterLoss.avgNet} currency={cur} size="inherit" />}
            hint={`Average; ${pct(st.afterLoss.winRate)} won, of ${run(st.afterLoss.trades, "trade")}`}
            empty={!s.trades}
          />
          <StatTile
            label="Trade after a win"
            value={st.afterWin.avgNet == null ? <span className="text-subtle">—</span> : <PnL amount={st.afterWin.avgNet} currency={cur} size="inherit" />}
            hint={`Average; ${pct(st.afterWin.winRate)} won, of ${run(st.afterWin.trades, "trade")}`}
            empty={!s.trades}
          />
        </div>
        {st.current.kind !== "none" && (
          <p className="text-sm text-muted">
            Right now: {st.current.length} {st.current.kind === "win" ? (st.current.length === 1 ? "win" : "wins") : st.current.length === 1 ? "loss" : "losses"} in a
            row.
          </p>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        {r.withStop > 0 && (
          <Breakdown title="By result in R" group="Result" rows={byR(trades)} currency={cur} note="Trades with a planned stop" />
        )}
        <Breakdown
          title="By playbook"
          group="Setup"
          rows={trades.some((t) => t.journal.playbookId) ? byPlaybook(trades, new Map(playbooks.map((p) => [p.id, p.name]))) : []}
          currency={cur}
          empty="No trades linked to a playbook in this range. Pick a setup on a trade's page to compare them here."
        />
        <Breakdown
          title="Mistakes"
          group="Mistake"
          rows={trades.some((t) => t.journal.mistakes.length) ? byMistake(trades) : []}
          currency={cur}
          note="Costliest first; a trade can count twice"
          empty="No mistakes logged in this range. Add them on a trade's page or in bulk from Trades."
        />
        <Breakdown title="By symbol" group="Symbol" rows={bySymbol(trades)} currency={cur} note="Most traded first" />
        {cur === "USD" && account.connector !== "delta_india" && trades.some((t) => !t.sample && (t.instrument === "stock" || t.option)) && (
          <Suspense fallback={<Card className="h-40 animate-pulse" aria-label="Loading the sector breakdown" />}>
            <BySector trades={trades.filter((t) => !t.sample && (t.instrument === "stock" || t.option))} currency={cur} />
          </Suspense>
        )}
        <Breakdown title="Long vs short" group="Side" rows={bySide(trades)} currency={cur} />
        <Breakdown title="Time of day" group="Hour" rows={byHour(trades, zone)} currency={cur} note={`Hour opened, ${zl}`} />
        <Breakdown title="Day of week" group="Day" rows={byWeekday(trades, zone)} currency={cur} note={`Day opened, ${zl}`} />
        <Breakdown title="Hold time" group="Held" rows={byHold(trades)} currency={cur} note="Open to close" />
        <Breakdown
          title="Tags"
          group="Tag"
          rows={tagged ? byTag(trades) : []}
          currency={cur}
          note="A trade with two tags counts in both"
          empty="No tagged trades in this range. Add tags on a trade's page to compare setups here."
        />
        {hasOptions && <Breakdown title="Days to expiry" group="At entry" rows={byDte(trades, zone)} currency={cur} note="Options only" />}
      </div>
    </div>
  );
}

export default function ReportsPage({ searchParams }: PageProps<"/reports">) {
  return (
    <Page>
      <PageHeader
        title="Reports"
        description="Break your results down to find what works and what costs you."
        actions={
          <Link href="/reports/compare" className={buttonClasses("secondary")}>
            <GitCompareArrows aria-hidden className="size-4" /> Compare
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <ReportsBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
