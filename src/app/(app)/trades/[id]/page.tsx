import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Page, PageSkeleton } from "@/components/shell/page";
import { Badge, Card, PnL } from "@/components/ui/display";
import { Banner } from "@/components/ui/feedback";
import { getActiveAccount } from "@/lib/session";
import { getPlaybook, getTrade, listMistakes, listPlaybooks, listShots, listTags } from "@/lib/data/store";
import { Screenshots } from "@/components/ui/screenshots";
import { ChartCard } from "./chart-card";
import { LivePnl } from "./live-pnl";
import { conversionRate } from "@/lib/brokers/delta/mapping";
import { displaySymbol, displayZone, fmtDate, fmtPrice, fmtTime, holdTime, zoneLabel } from "@/lib/display";
import { formatMoney } from "@/lib/format";
import { NotesCard, PlanCard, TagsCard } from "./journal-panel";
import { PlaybookCard } from "./playbook-card";
import { MistakesCard } from "./mistakes-card";
import { NewsCard } from "./news-card";
import { capitalUsed, ownCapital, returnOnCapital } from "@/lib/domain/capital";

export const metadata = { title: "Trade · Ledgerline" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="text-sm text-fg num">{children}</dd>
    </div>
  );
}

async function TradeBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { account } = await getActiveAccount();
  const found = await getTrade(account.id, id);
  if (!found) notFound();
  const { trade: t, fills } = found;
  const [tags, playbooks, current, usedMistakes, shots] = await Promise.all([
    listTags(account.id),
    listPlaybooks(),
    t.journal.playbookId ? getPlaybook(t.journal.playbookId) : Promise.resolve(undefined),
    listMistakes(account.id),
    listShots({ tradeKey: t.journal.tradeKey }),
  ]);
  const zone = displayZone(account);
  const liveRate = !t.closedAt && !t.sample && account.connector === "delta_india" ? conversionRate("USD", account.currency) : null;
  const cur = account.currency;
  const mult = fills[0]?.multiplier ?? 1;

  // R multiple: net P&L divided by the money at risk between entry and planned stop.
  const stop = t.journal.plannedStop;
  const riskPerUnit = stop != null ? Math.abs(t.avgEntry - stop) : 0;
  const risk = riskPerUnit * t.maxQty * mult;
  const r = t.closedAt && risk > 0 ? t.netPnl / risk : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <Link href="/trades" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
            <ArrowLeft aria-hidden className="size-4" /> All trades
          </Link>
          <h1 className="break-words text-xl text-fg">{displaySymbol(t)}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={t.side === "long" ? "accent" : "neutral"}>{t.side === "long" ? "Long" : "Short"}</Badge>
            {!t.closedAt ? (
              <Badge tone="warning">Open</Badge>
            ) : t.netPnl > 0 ? (
              <Badge tone="profit">Win</Badge>
            ) : t.netPnl < 0 ? (
              <Badge tone="loss">Loss</Badge>
            ) : (
              <Badge>Even</Badge>
            )}
            {t.closedByExpiry && <Badge tone="outline">Expired</Badge>}
            {t.sample && <Badge tone="outline">Sample</Badge>}
            <span className="text-sm text-muted">{fmtDate(t.openedAt, zone)}</span>
          </div>
        </div>
        {liveRate && t.openQty && t.openCash != null ? (
          <LivePnl
            symbol={t.symbol}
            side={t.side}
            openQty={t.openQty}
            openCash={t.openCash}
            multiplier={t.multiplier || 1}
            currency={cur}
            rate={liveRate}
          />
        ) : (
        <div className="flex flex-col items-end gap-1">
          <span className="text-xs text-muted">Net P&L</span>
          {t.closedAt ? <PnL amount={t.netPnl} currency={cur} size="xl" /> : <span className="text-xl text-subtle">Open</span>}
          {r != null && (
            <span className={`text-sm num ${r >= 0 ? "text-profit" : "text-loss"}`}>
              {r >= 0 ? "+" : "−"}
              {Math.abs(r).toFixed(2)}R
            </span>
          )}
        </div>
        )}
      </div>

      {!t.closedAt && (
        <Banner tone="warning">
          {liveRate
            ? "This position is still open. Running P&L updates live from Delta's mark price; net P&L with fees appears once it's closed."
            : "This position is still open. P&L appears once it's closed."}
        </Banner>
      )}

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense fallback={<Card className="h-80 animate-pulse" aria-label="Loading the price chart" />}>
            <ChartCard account={account} trade={t} journal={t.journal} fills={fills} zone={zone} />
          </Suspense>
          <Card>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              <Fact label={`Opened (${zoneLabel(zone)})`}>{fmtTime(t.openedAt, zone)}</Fact>
              <Fact label={`Closed (${zoneLabel(zone)})`}>{t.closedAt ? fmtTime(t.closedAt, zone) : "—"}</Fact>
              <Fact label="Held">{holdTime(t)}</Fact>
              <Fact label="Max size">{t.maxQty}</Fact>
              <Fact label="Avg entry">{fmtPrice(t.avgEntry, cur)}</Fact>
              <Fact label="Avg exit">{fmtPrice(t.avgExit, cur)}</Fact>
              {t.margin != null ? (
                <>
                  <Fact label="Your capital (margin)">{formatMoney(ownCapital(t), cur)}</Fact>
                  <Fact label="Leverage">{t.leverage != null ? `${t.leverage}×` : "—"}</Fact>
                  <Fact label="Position value">{formatMoney(capitalUsed(t), cur)}</Fact>
                </>
              ) : (
                <Fact label={t.instrument === "future" || t.instrument === "perpetual" ? "Capital (position value)" : "Capital used"}>
                  {formatMoney(capitalUsed(t), cur)}
                </Fact>
              )}
              <Fact label="Return on capital">
                {(() => {
                  const roc = returnOnCapital(t);
                  return roc == null ? "—" : `${roc >= 0 ? "+" : "−"}${Math.abs(roc * 100).toFixed(2)}%`;
                })()}
              </Fact>
              <Fact label="Gross P&L">{t.closedAt ? formatMoney(t.grossPnl, cur, { sign: true }) : "—"}</Fact>
              <Fact label="Fees">{formatMoney(t.fees, cur)}</Fact>
              {(t.instrument === "perpetual" || t.funding !== 0) && (
                <Fact label="Funding">{t.funding === 0 ? formatMoney(0, cur) : formatMoney(t.funding, cur, { sign: true })}</Fact>
              )}
            </dl>
          </Card>

          <Card className="overflow-x-auto p-0 md:p-0">
            <h2 className="px-4 pt-4 text-lg text-fg md:px-5">Fills</h2>
            <table className="mt-2 w-full min-w-[36rem] text-sm">
              <caption className="sr-only">Fills in this trade, oldest first</caption>
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-border">
                  <th scope="col" className="px-4 py-2 font-medium">Time ({zoneLabel(zone)})</th>
                  <th scope="col" className="px-4 py-2 font-medium">Side</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Qty</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Price</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Fee</th>
                  <th scope="col" className="px-4 py-2 font-medium">Order</th>
                </tr>
              </thead>
              <tbody>
                {fills.map((f) => (
                  <tr key={f.id} className="border-b border-border last:border-0">
                    <td className="whitespace-nowrap px-4 py-2 text-muted num">{fmtTime(f.time, zone)}</td>
                    <td className="px-4 py-2">
                      <span className={f.side === "buy" ? "text-profit" : "text-loss"}>{f.side === "buy" ? "Buy" : "Sell"}</span>
                      {f.positionEffect && <span className="text-xs text-subtle"> to {f.positionEffect}</span>}
                    </td>
                    <td className="px-4 py-2 text-right num">{f.qty}</td>
                    <td className="px-4 py-2 text-right num">{fmtPrice(f.price, cur)}</td>
                    <td className="px-4 py-2 text-right num">{formatMoney(f.fee, cur)}</td>
                    <td className="px-4 py-2 text-xs text-muted">{f.orderType?.replace("_order", "").toUpperCase() ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {cur === "USD" && account.connector !== "delta_india" && !t.sample && (t.instrument === "stock" || t.option) && (
            <Suspense fallback={null}>
              <NewsCard symbol={t.option?.underlying ?? t.symbol} openedAt={t.openedAt} closedAt={t.closedAt} zone={zone} />
            </Suspense>
          )}
          <NotesCard tradeKey={t.journal.tradeKey} initial={t.journal.notes} />
          <Screenshots target={{ tradeKey: t.journal.tradeKey }} shots={shots} />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <PlaybookCard tradeKey={t.journal.tradeKey} playbooks={playbooks} current={current} checks={t.journal.playbookChecks} />
          <MistakesCard tradeKey={t.journal.tradeKey} initial={t.journal.mistakes} used={usedMistakes} />
          <TagsCard tradeKey={t.journal.tradeKey} initial={t.journal.tags} suggestions={tags} />
          <PlanCard
            tradeKey={t.journal.tradeKey}
            stop={t.journal.plannedStop}
            target={t.journal.plannedTarget}
            prefix={cur === "INR" ? "₹" : "$"}
          />
        </div>
      </div>
    </div>
  );
}

export default function TradePage({ params }: PageProps<"/trades/[id]">) {
  return (
    <Page>
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <TradeBody params={params} />
      </Suspense>
    </Page>
  );
}
