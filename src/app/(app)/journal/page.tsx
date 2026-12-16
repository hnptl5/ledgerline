import { Suspense } from "react";
import Link from "next/link";
import { NotebookPen } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { MonthNav, pickMonth, shiftDay, shiftMonth } from "@/components/shell/month-nav";
import { Badge, Card, PnL } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { getActiveAccount } from "@/lib/session";
import { getGoals, listJournalDays, listRules, listTrades, shotCountsByDay } from "@/lib/data/store";
import { checkDay } from "@/lib/domain/goals";
import { dailyResults, localDate } from "@/lib/domain/stats";
import { displayZone } from "@/lib/display";
import { RulesCard } from "./rules-card";

export const metadata = { title: "Journal · Ledgerline" };

const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

async function JournalBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { account } = await getActiveAccount();
  const zone = displayZone(account);
  const today = localDate(new Date().toISOString(), zone);
  const month = pickMonth(sp.month, today.slice(0, 7));
  const from = `${month}-01`;
  const to = shiftDay(`${shiftMonth(month, 1)}-01`, -1);
  const [trades, entries, rules, goals, shotDays] = await Promise.all([
    listTrades(account.id),
    listJournalDays(account.id, from, to),
    listRules(),
    getGoals(account.id),
    shotCountsByDay(account.id, from, to),
  ]);

  const results = new Map(dailyResults(trades, zone).filter((d) => d.date >= from && d.date <= to).map((d) => [d.date, d]));
  const byDay = new Map(entries.map((e) => [e.day, e]));
  const days = [...new Set([...results.keys(), ...byDay.keys()])].sort().reverse();
  const ruleIds = new Set(rules.map((r) => r.id));

  return (
    <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
      <Card className="flex min-w-0 flex-col gap-1 p-0 md:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 md:px-5">
          <MonthNav month={month} path="/journal" />
          <span className="text-xs text-subtle">
            {days.length} day{days.length === 1 ? "" : "s"} · {entries.length} written up
          </span>
        </div>
        {days.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title="Nothing logged this month"
            help="Days you trade or write about show up here."
            action={
              <Link href={`/journal/${today}`} className={buttonClasses("secondary")}>
                Write today&apos;s journal
              </Link>
            }
          />
        ) : (
          <ul className="mt-2">
            {days.map((day) => {
              const r = results.get(day);
              const e = byDay.get(day);
              const kept = e ? e.followed.filter((id) => ruleIds.has(id)).length : 0;
              return (
                <li key={day} className="border-t border-border">
                  <Link href={`/journal/${day}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-fg">{dayLabel(day)}</span>
                        {day === today && <Badge tone="accent">Today</Badge>}
                        {r && checkDay(trades, day, zone, goals).broken && <Badge tone="loss">Limit broken</Badge>}
                        {e?.plan && <Badge>Plan</Badge>}
                        {e?.review && <Badge>Review</Badge>}
                        {e?.rating && <Badge>Process {e.rating}/5</Badge>}
                        {shotDays.get(day) ? (
                          <Badge>
                            {shotDays.get(day)} screenshot{shotDays.get(day) === 1 ? "" : "s"}
                          </Badge>
                        ) : null}
                        {e && rules.length > 0 && (
                          <Badge>
                            Rules {kept}/{rules.length}
                          </Badge>
                        )}
                      </span>
                      <span className="truncate text-xs text-muted">
                        {e?.review || e?.plan || (r ? "Not written up yet" : "")}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      {r ? <PnL amount={r.pnl} currency={account.currency} /> : <span className="text-sm text-subtle">No trades</span>}
                      {r && (
                        <span className="text-xs text-subtle num">
                          {r.trades} trade{r.trades === 1 ? "" : "s"}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <RulesCard rules={rules} />
    </div>
  );
}

export default async function JournalPage({ searchParams }: PageProps<"/journal">) {
  return (
    <Page>
      <PageHeader
        title="Journal"
        description="One page per trading day: your plan, your rules, your review."
        actions={<TodayLink />}
      />
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <JournalBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}

function TodayLink() {
  return (
    <Suspense fallback={null}>
      <TodayLinkInner />
    </Suspense>
  );
}

async function TodayLinkInner() {
  const { account } = await getActiveAccount();
  const today = localDate(new Date().toISOString(), displayZone(account));
  return (
    <Link href={`/journal/${today}`} className={buttonClasses()}>
      <NotebookPen aria-hidden className="size-4" /> Today&apos;s journal
    </Link>
  );
}
