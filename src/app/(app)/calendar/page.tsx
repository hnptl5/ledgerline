import { Suspense } from "react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { MonthNav, pickMonth } from "@/components/shell/month-nav";
import { Card, PnL } from "@/components/ui/display";
import { CalendarMonth } from "@/components/ui/calendar-month";
import { getActiveAccount } from "@/lib/session";
import { listTrades } from "@/lib/data/store";
import { dailyResults, localDate } from "@/lib/domain/stats";
import { displayZone } from "@/lib/display";

export const metadata = { title: "Calendar · Ledgerline" };

async function CalendarBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { account } = await getActiveAccount();
  const zone = displayZone(account);
  const today = localDate(new Date().toISOString(), zone);
  const month = pickMonth(sp.month, today.slice(0, 7));
  const days = dailyResults(await listTrades(account.id), zone).filter((d) => d.date.startsWith(month));
  const total = days.reduce((s, d) => s + d.pnl, 0);
  const green = days.filter((d) => d.pnl > 0).length;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthNav month={month} path="/calendar" />
        <p className="flex items-center gap-2 text-sm text-muted">
          <PnL amount={total} currency={account.currency} />
          <span>
            · {days.length} trading day{days.length === 1 ? "" : "s"} · {green} green
          </span>
        </p>
      </div>
      <CalendarMonth month={month} days={days} currency={account.currency} today={today} />
      {days.length === 0 && <p className="text-center text-sm text-muted">No closed trades this month.</p>}
    </Card>
  );
}

export default function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  return (
    <Page>
      <PageHeader title="Calendar" description="Daily net P&L, by the day each trade closed." />
      <Suspense fallback={<PageSkeleton rows={1} />}>
        <CalendarBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
