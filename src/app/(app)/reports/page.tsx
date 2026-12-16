import { Suspense } from "react";
import Link from "next/link";
import { Inbox, Upload } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { RangePicker, closedInRange, pickRange } from "@/components/shell/range-picker";
import { Card, PnL, StatTile } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { getActiveAccount } from "@/lib/session";
import { listPlaybooks, listTrades } from "@/lib/data/store";
import { computeStats } from "@/lib/domain/stats";
import { byDte, byHold, byHour, byMistake, byPlaybook, bySide, bySymbol, byTag, byWeekday } from "@/lib/domain/reports";
import { displayZone, zoneLabel } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { Breakdown } from "./breakdown";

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
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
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
      <PageHeader title="Reports" description="Break your results down to find what works and what costs you." />
      <Suspense fallback={<PageSkeleton rows={3} />}>
        <ReportsBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
