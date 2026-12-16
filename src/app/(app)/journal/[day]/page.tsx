import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Page, PageSkeleton } from "@/components/shell/page";
import { shiftDay } from "@/components/shell/month-nav";
import { Badge, Card, PnL, StatTile } from "@/components/ui/display";
import { getActiveAccount } from "@/lib/session";
import { getGoals, getJournalDay, listRules, listShots, listTrades } from "@/lib/data/store";
import { Screenshots } from "@/components/ui/screenshots";
import { checkDay } from "@/lib/domain/goals";
import { LimitMeter } from "@/components/ui/limit-meter";
import { isDay } from "@/lib/data/repo";
import { computeStats, localDate } from "@/lib/domain/stats";
import { displaySymbol, displayZone, fmtTime, zoneLabel } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { DayForm } from "../day-form";
import { RulesCard } from "../rules-card";

export const metadata = { title: "Journal day · Ledgerline" };

const longDate = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const step = "grid size-10 place-items-center rounded-md border border-border bg-surface text-muted hover:border-border-input hover:text-fg";

async function DayBody({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isDay(day)) notFound();
  const { account } = await getActiveAccount();
  const zone = displayZone(account);
  const cur = account.currency;
  const today = localDate(new Date().toISOString(), zone);
  const [all, entry, rules, goals, shots] = await Promise.all([
    listTrades(account.id),
    getJournalDay(account.id, day),
    listRules(),
    getGoals(account.id),
    listShots({ accountId: account.id, day }),
  ]);
  const limits = checkDay(all, day, zone, goals).checks;
  const trades = all.filter((t) => t.closedAt && localDate(t.closedAt, zone) === day).sort((a, b) => (a.openedAt < b.openedAt ? -1 : 1));
  const s = computeStats(trades);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Link href={`/journal?month=${day.slice(0, 7)}`} className="text-sm text-accent hover:underline">
            ← All days
          </Link>
          <h1 className="flex flex-wrap items-center gap-2 text-xl text-fg">
            {longDate(day)}
            {day === today && <Badge tone="accent">Today</Badge>}
          </h1>
          <p className="text-sm text-muted">{account.name}</p>
        </div>
        <nav aria-label="Other days" className="flex gap-2">
          <Link href={`/journal/${shiftDay(day, -1)}`} aria-label="Previous day" className={step}>
            <ChevronLeft aria-hidden className="size-5" />
          </Link>
          <Link href={`/journal/${shiftDay(day, 1)}`} aria-label="Next day" className={step}>
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </nav>
      </div>

      <section aria-label="The day in numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Net P&L" value={<PnL amount={s.netPnl} currency={cur} size="inherit" />} hint={`Gross ${formatMoney(s.grossPnl, cur, { sign: true })}`} empty={!s.trades} />
        <StatTile label="Trades" value={s.trades || undefined} hint={s.trades ? `${s.wins} won · ${s.losses} lost` : undefined} empty={!s.trades} />
        <StatTile label="Win rate" value={s.winRate != null ? `${Math.round(s.winRate * 100)}%` : undefined} empty={s.winRate == null} />
        <StatTile label="Fees" value={s.trades ? <span className="num">{formatMoney(s.fees, cur)}</span> : undefined} empty={!s.trades} />
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <DayForm key={`${account.id}:${day}`} day={day} entry={entry} rules={rules} />
          <Screenshots key={`shots:${account.id}:${day}`} target={{ day }} shots={shots} title="Screenshots of the day" />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {limits.length > 0 && (
            <Card className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg text-fg">Limits</h2>
                <Link href="/goals" className="text-sm text-accent hover:underline">
                  Edit goals
                </Link>
              </div>
              {limits.map((c) => (
                <LimitMeter key={c.kind} check={c} currency={cur} />
              ))}
            </Card>
          )}
          <Card className="flex flex-col gap-1 p-0 md:p-0">
            <div className="flex items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
              <h2 className="text-lg text-fg">Trades</h2>
              <span className="text-xs text-subtle">Closed this day · {zoneLabel(zone)}</span>
            </div>
            {trades.length === 0 ? (
              <p className="px-4 pb-5 pt-3 text-sm text-muted md:px-5">No trades closed on this day.</p>
            ) : (
              <ul className="mt-2">
                {trades.map((t) => (
                  <li key={t.id} className="border-t border-border">
                    <Link href={`/trades/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-semibold text-fg">{displaySymbol(t)}</span>
                        <span className="text-xs text-muted num">
                          {fmtTime(t.openedAt, zone)} → {fmtTime(t.closedAt!, zone)} · <span className="capitalize">{t.side}</span>
                        </span>
                      </span>
                      <PnL amount={t.netPnl} currency={cur} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <RulesCard rules={rules} />
        </div>
      </div>
    </>
  );
}

export default function JournalDayPage({ params }: PageProps<"/journal/[day]">) {
  return (
    <Page>
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <DayBody params={params} />
      </Suspense>
    </Page>
  );
}
