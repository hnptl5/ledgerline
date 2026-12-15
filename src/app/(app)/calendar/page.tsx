import { Suspense } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Card, PnL } from "@/components/ui/display";
import { CalendarMonth } from "@/components/ui/calendar-month";
import { getActiveAccount } from "@/lib/session";
import { listTrades } from "@/lib/data/store";
import { dailyResults, localDate } from "@/lib/domain/stats";
import { displayZone } from "@/lib/display";

export const metadata = { title: "Calendar · Ledgerline" };

function shift(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function CalendarBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { account } = await getActiveAccount();
  const zone = displayZone(account);
  const today = localDate(new Date().toISOString(), zone);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const days = dailyResults(await listTrades(account.id), zone).filter((d) => d.date.startsWith(month));
  const total = days.reduce((s, d) => s + d.pnl, 0);
  const green = days.filter((d) => d.pnl > 0).length;
  const title = new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Link
            href={`/calendar?month=${shift(month, -1)}`}
            aria-label="Previous month"
            className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </Link>
          <h2 className="min-w-40 text-center text-lg text-fg" aria-live="polite">
            {title}
          </h2>
          <Link
            href={`/calendar?month=${shift(month, 1)}`}
            aria-label="Next month"
            className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
          >
            <ChevronRight aria-hidden className="size-5" />
          </Link>
        </div>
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
