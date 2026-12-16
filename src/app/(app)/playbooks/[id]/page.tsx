import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Page, PageSkeleton } from "@/components/shell/page";
import { Badge, Card, PnL, StatTile } from "@/components/ui/display";
import { getActiveAccount } from "@/lib/session";
import { getPlaybook, listTrades } from "@/lib/data/store";
import { computeStats } from "@/lib/domain/stats";
import { byAdherence } from "@/lib/domain/reports";
import { displaySymbol, displayZone, fmtDateTime } from "@/lib/display";
import { Breakdown } from "../../reports/breakdown";
import { PlaybookForm } from "../playbook-form";

export const metadata = { title: "Playbook · Ledgerline" };

async function PlaybookBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pb = await getPlaybook(id);
  if (!pb) notFound();
  const { account } = await getActiveAccount();
  const cur = account.currency;
  const zone = displayZone(account);
  const linked = (await listTrades(account.id)).filter((t) => t.journal.playbookId === pb.id);
  const closed = linked.filter((t) => t.closedAt);
  const s = computeStats(closed);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href="/playbooks" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
          <ArrowLeft aria-hidden className="size-4" /> Playbooks
        </Link>
        <h1 className="break-words text-xl text-fg">{pb.name}</h1>
        {pb.description && <p className="max-w-3xl whitespace-pre-line text-sm text-muted">{pb.description}</p>}
        <p className="text-xs text-subtle">Numbers for {account.name}, all time.</p>
      </div>

      <section aria-label="How this setup performs" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Net P&L" value={<PnL amount={s.netPnl} currency={cur} size="inherit" />} hint={`${s.trades} closed trade${s.trades === 1 ? "" : "s"}`} empty={!s.trades} />
        <StatTile label="Win rate" value={s.winRate != null ? `${Math.round(s.winRate * 100)}%` : undefined} hint={`${s.wins} won · ${s.losses} lost`} empty={s.winRate == null} />
        <StatTile label="Expectancy" value={s.expectancy != null ? <PnL amount={s.expectancy} currency={cur} size="inherit" /> : undefined} hint="Average per trade" empty={s.expectancy == null} />
        <StatTile
          label="Profit factor"
          value={s.profitFactor != null ? s.profitFactor.toFixed(2) : s.wins ? "No losses" : undefined}
          hint="Gross wins ÷ gross losses"
          empty={s.profitFactor == null && !s.wins}
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-6">
          {pb.criteria.length > 0 && (
            <Breakdown
              title="Did you follow it?"
              group="Criteria"
              rows={byAdherence(closed, pb.criteria)}
              currency={cur}
              note="From each trade's checklist"
              empty="No closed trades linked yet."
            />
          )}
          <Card className="flex flex-col gap-1 p-0 md:p-0">
            <div className="flex items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
              <h2 className="text-lg text-fg">Trades</h2>
              <span className="text-xs text-subtle">{linked.length} linked</span>
            </div>
            {linked.length === 0 ? (
              <p className="px-4 pb-5 pt-3 text-sm text-muted md:px-5">
                No trades yet. Open a trade and choose this playbook in its Playbook box.
              </p>
            ) : (
              <ul className="mt-2">
                {linked.map((t) => {
                  const met = t.journal.playbookChecks.filter((c) => pb.criteria.some((x) => x.id === c)).length;
                  return (
                    <li key={t.id} className="border-t border-border">
                      <Link href={`/trades/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="truncate text-sm font-semibold text-fg">{displaySymbol(t)}</span>
                          <span className="text-xs text-muted num">
                            {fmtDateTime(t.openedAt, zone)} · <span className="capitalize">{t.side}</span>
                            {pb.criteria.length > 0 && ` · ${met}/${pb.criteria.length} criteria`}
                          </span>
                        </span>
                        {t.closedAt ? <PnL amount={t.netPnl} currency={cur} /> : <Badge tone="warning">Open</Badge>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
        <div className="min-w-0">
          <PlaybookForm key={pb.id} playbook={pb} />
        </div>
      </div>
    </>
  );
}

export default function PlaybookPage({ params }: PageProps<"/playbooks/[id]">) {
  return (
    <Page>
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <PlaybookBody params={params} />
      </Suspense>
    </Page>
  );
}
