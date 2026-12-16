import { Suspense } from "react";
import Link from "next/link";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Badge, Card, PnL, StatTile } from "@/components/ui/display";
import { LimitMeter } from "@/components/ui/limit-meter";
import { getActiveAccount } from "@/lib/session";
import { getGoals, listTrades } from "@/lib/data/store";
import { checkDay, goalHistory, hasAny } from "@/lib/domain/goals";
import { localDate } from "@/lib/domain/stats";
import { displayZone } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { GoalsForm } from "./goals-form";

export const metadata = { title: "Goals · Ledgerline" };

const LIMIT_NAMES = { dailyMaxLoss: "Daily loss", maxLossPerTrade: "Trade loss", maxTradesPerDay: "Too many trades" } as const;
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

async function GoalsBody() {
  const { account } = await getActiveAccount();
  const [goals, trades] = await Promise.all([getGoals(account.id), listTrades(account.id)]);
  const cur = account.currency;
  const zone = displayZone(account);
  const today = localDate(new Date().toISOString(), zone);
  const set = hasAny(goals);
  const todayCheck = checkDay(trades, today, zone, goals);
  const month = today.slice(0, 7);
  const monthNet = trades.filter((t) => t.closedAt && localDate(t.closedAt, zone).startsWith(month)).reduce((s, t) => s + t.netPnl, 0);
  const h = goalHistory(trades, zone, goals);
  const riskSet = goals.dailyMaxLoss != null || goals.maxLossPerTrade != null || goals.maxTradesPerDay != null;

  return (
    <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
      <div className="flex min-w-0 flex-col gap-6">
        {!set ? (
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg text-fg">No goals yet</h2>
            <p className="text-sm text-muted">
              Set a daily max loss and a trade limit first: they&apos;re the ones that protect the account. Ledgerline then checks every day
              against them, warns you on the dashboard, and shows what the days you broke them cost.
            </p>
          </Card>
        ) : (
          <>
            <Card className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-lg text-fg">Today</h2>
                <Link href={`/journal/${today}`} className="text-sm text-accent hover:underline">
                  Today&apos;s journal
                </Link>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {todayCheck.checks.map((c) => (
                  <LimitMeter key={c.kind} check={c} currency={cur} />
                ))}
                {goals.monthlyGoal != null && (
                  <LimitMeter
                    check={{
                      kind: "dailyProfitGoal",
                      label: "This month",
                      limit: goals.monthlyGoal,
                      value: Math.max(0, Math.round(monthNet * 100) / 100),
                      status: monthNet >= goals.monthlyGoal ? "reached" : "ok",
                    }}
                    currency={cur}
                  />
                )}
              </div>
            </Card>

            {riskSet && h.days.length > 0 && (
              <section aria-label="How often you keep your limits" className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatTile label="Days in a row within limits" value={<span className="num">{h.streak}</span>} hint="Up to your latest trading day" />
                <StatTile label="Days a limit broke" value={<span className="num">{h.brokenDays}</span>} hint={`of ${h.days.length} trading days`} />
                <StatTile label="P&L, limits kept" value={<PnL amount={h.netKept} currency={cur} size="inherit" />} hint="All days every limit held" />
                <StatTile label="P&L, limit broken" value={<PnL amount={h.netBroken} currency={cur} size="inherit" />} hint="All days a limit broke" />
              </section>
            )}

            {h.days.length > 0 && (
              <Card className="flex flex-col gap-1 p-0 md:p-0">
                <div className="flex items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
                  <h2 className="text-lg text-fg">Recent days</h2>
                  <span className="text-xs text-subtle">Checked against your current goals</span>
                </div>
                <ul className="mt-2">
                  {h.days.slice(0, 30).map((d) => (
                    <li key={d.day} className="border-t border-border">
                      <Link href={`/journal/${d.day}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5">
                        <span className="flex min-w-0 flex-col gap-1">
                          <span className="text-sm font-semibold text-fg">{dayLabel(d.day)}</span>
                          <span className="flex flex-wrap gap-1.5">
                            {d.checks
                              .filter((c) => c.status === "broken")
                              .map((c) => (
                                <Badge key={c.kind} tone="loss">
                                  {LIMIT_NAMES[c.kind as keyof typeof LIMIT_NAMES]}
                                </Badge>
                              ))}
                            {d.checks.some((c) => c.status === "reached") && <Badge tone="profit">Goal reached</Badge>}
                            {!d.broken && riskSet && <span className="text-xs text-subtle">Within limits</span>}
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5">
                          <PnL amount={d.net} currency={cur} />
                          <span className="text-xs text-subtle num">
                            {d.trades} trade{d.trades === 1 ? "" : "s"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
      <div className="min-w-0">
        <GoalsForm key={account.id} goals={goals} prefix={cur === "INR" ? "₹" : "$"} accountName={account.name} />
        {set && goals.dailyMaxLoss != null && (
          <p className="mt-3 px-1 text-xs text-subtle">
            Daily max loss {formatMoney(goals.dailyMaxLoss, cur)} counts trades closed that day, after fees and funding.
          </p>
        )}
      </div>
    </div>
  );
}

export default function GoalsPage() {
  return (
    <Page>
      <PageHeader title="Goals" description="Limits that protect your account, and targets to aim for. Set for each account." />
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <GoalsBody />
      </Suspense>
    </Page>
  );
}
