import { Suspense } from "react";
import Link from "next/link";
import { Inbox, SearchX, Upload } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Badge, Card, PnL, StatStrip, StripCell, Tag, tableHead } from "@/components/ui/display";
import { ViewTabs } from "@/components/shell/view-tabs";
import { computeStats } from "@/lib/domain/stats";
import { Banner, EmptyState } from "@/components/ui/feedback";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { getActiveAccount } from "@/lib/session";
import { listMistakes, listPlaybooks, listTags, listTrades, type TradeFilter, type JournaledTrade } from "@/lib/data/store";
import { BULK_FORM, BulkBar, SelectAll } from "./bulk-bar";
import { displaySymbol, displayZone, fmtDateTime, fmtPrice, holdTime, zoneLabel } from "@/lib/display";
import type { BrokerAccount } from "@/lib/domain/types";
import { capitalUsed, ownCapital } from "@/lib/domain/capital";
import { formatMoney } from "@/lib/format";

export const metadata = { title: "Trades · Ledgerline" };

type SP = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : undefined;
}

function ResultBadge({ t }: { t: JournaledTrade }) {
  if (!t.closedAt) return <Badge tone="warning">Open</Badge>;
  if (t.netPnl > 0) return <Badge tone="profit">Win</Badge>;
  if (t.netPnl < 0) return <Badge tone="loss">Loss</Badge>;
  return <Badge>Even</Badge>;
}

function TradeRows({ trades, account }: { trades: JournaledTrade[]; account: BrokerAccount }) {
  const zone = displayZone(account);
  return (
    <>
      {/* Desktop table */}
      <Card flush className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[64rem] text-sm">
          <caption className="sr-only">Trades for {account.name}, newest first</caption>
          <thead className={`text-left ${tableHead}`}>
            <tr className="border-b border-border">
              <th scope="col" className="w-10 py-3 pl-4">
                <SelectAll />
              </th>
              <th scope="col" className="px-4 py-3">Opened ({zoneLabel(zone)})</th>
              <th scope="col" className="px-4 py-3">Symbol</th>
              <th scope="col" className="px-4 py-3">Side</th>
              <th scope="col" className="px-4 py-3 text-right">Qty</th>
              <th scope="col" className="px-4 py-3 text-right">Entry</th>
              <th scope="col" className="px-4 py-3 text-right">Exit</th>
              <th scope="col" className="px-4 py-3 text-right">
                <abbr title="Your own money in the trade. Futures with leverage: the most margin the position held. Otherwise: largest position × average entry price." className="no-underline">
                  Capital
                </abbr>
              </th>
              <th scope="col" className="px-4 py-3 text-right">Held</th>
              <th scope="col" className="px-4 py-3 text-right" aria-sort="none">Net P&L</th>
              <th scope="col" className="px-4 py-3">Result</th>
              <th scope="col" className="px-4 py-3">Tags</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.id} className="border-b border-border last:border-0 hover:bg-surface-raised has-[:checked]:bg-surface-raised">
                <td className="py-3 pl-4">
                  <input
                    suppressHydrationWarning
                    type="checkbox"
                    form={BULK_FORM}
                    name="key"
                    value={t.journal.tradeKey}
                    aria-label={`Select ${displaySymbol(t)}, opened ${fmtDateTime(t.openedAt, zone)}`}
                    className="size-4 accent-accent"
                  />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-muted num">{fmtDateTime(t.openedAt, zone)}</td>
                <td className="max-w-56 px-4 py-3">
                  <Link href={`/trades/${t.id}`} className="block truncate font-semibold text-fg hover:text-accent" title={t.symbol}>
                    {displaySymbol(t)}
                  </Link>
                </td>
                <td className="px-4 py-3 capitalize">{t.side}</td>
                <td className="px-4 py-3 text-right num">{t.maxQty}</td>
                <td className="px-4 py-3 text-right num">{fmtPrice(t.avgEntry, account.currency)}</td>
                <td className="px-4 py-3 text-right num">{fmtPrice(t.avgExit, account.currency)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right num">
                  {formatMoney(ownCapital(t), account.currency)}
                  {t.margin != null && t.leverage != null && (
                    <span className="block text-xs text-subtle" title={`Position value ${formatMoney(capitalUsed(t), account.currency)}`}>
                      {t.leverage}× leverage
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right text-muted num">{holdTime(t)}</td>
                <td className="px-4 py-3 text-right">
                  {t.closedAt ? <PnL amount={t.netPnl} currency={account.currency} /> : <span className="text-subtle">—</span>}
                </td>
                <td className="px-4 py-3">
                  <ResultBadge t={t} />
                </td>
                <td className="min-w-48 max-w-80 px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {t.journal.tags.map((tag) => (
                      <Tag key={tag} name={tag} />
                    ))}
                    {t.journal.mistakes.length > 0 && (
                      <Badge tone="loss">
                        {t.journal.mistakes.length} mistake{t.journal.mistakes.length === 1 ? "" : "s"}
                      </Badge>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Phone cards */}
      <ul className="flex flex-col gap-2 md:hidden" aria-label={`Trades for ${account.name}`}>
        {trades.map((t) => (
          <li key={t.id}>
            <Link href={`/trades/${t.id}`} className="block">
              <Card variant="interactive" className="flex flex-col gap-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-fg">{displaySymbol(t)}</span>
                  {t.closedAt ? <PnL amount={t.netPnl} currency={account.currency} /> : <Badge tone="warning">Open</Badge>}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-muted">
                  <span className="num">
                    {fmtDateTime(t.openedAt, zone)} · <span className="capitalize">{t.side}</span> {t.maxQty} · {formatMoney(ownCapital(t), account.currency)}
                    {t.leverage != null && t.margin != null ? ` at ${t.leverage}×` : ""}
                  </span>
                  <span className="num">{holdTime(t)}</span>
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

async function TradesBody({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const filter: TradeFilter = {
    symbol: one(sp.q),
    result: one(sp.result) as TradeFilter["result"],
    from: one(sp.from),
    to: one(sp.to),
    tag: one(sp.tag),
    side: (["long", "short"] as const).find((s) => s === one(sp.side)),
    playbook: one(sp.playbook),
    mistake: one(sp.mistake),
  };
  const filtered = Object.values(filter).some(Boolean);
  const { account } = await getActiveAccount();
  const [trades, playbooks, tags, mistakes] = await Promise.all([
    listTrades(account.id, filter),
    listPlaybooks(),
    listTags(account.id),
    listMistakes(account.id),
  ]);
  const all = filtered ? await listTrades(account.id) : trades;
  const sample = all.length > 0 && all.every((t) => t.sample);
  // Symbols you've traded, most traded first, as suggestions in the filter.
  const counts = new Map<string, number>();
  for (const t of all) {
    const s = t.option?.underlying ?? t.symbol;
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const symbols = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 100).map(([s]) => s);

  const st = computeStats(trades);
  const open = trades.filter((t) => !t.closedAt).length;
  const cur = account.currency;

  return (
    <div className="flex flex-col gap-4">
      <ViewTabs current="/trades" />

      {sample && (
        <Banner tone="info" action={<Link href="/settings" className="text-sm font-semibold text-accent hover:underline">Manage</Link>}>
          These are made-up sample trades so you can look around. Clear them in Settings once your real trades are in.
        </Banner>
      )}

      {trades.length > 0 && (
        <StatStrip label={filtered ? "Totals for these trades" : "Totals"}>
          <StripCell label="Net P&L" value={st.trades ? <PnL amount={st.netPnl} currency={cur} size="inherit" /> : <span className="text-subtle">—</span>}>
            {formatMoney(st.fees, cur)} fees
          </StripCell>
          <StripCell label="Closed trades" value={st.trades}>
            {st.wins} won · {st.losses} lost
          </StripCell>
          <StripCell label="Win rate" value={st.winRate != null ? `${(st.winRate * 100).toFixed(1)}%` : <span className="text-subtle">—</span>}>
            {st.profitFactor != null ? `Profit factor ${st.profitFactor.toFixed(2)}` : "Profit factor —"}
          </StripCell>
          <StripCell label="Open" value={open}>
            {open ? "Still running" : "None open"}
          </StripCell>
        </StatStrip>
      )}

      <Card>
        <form suppressHydrationWarning method="get" className="grid grid-cols-2 items-end gap-3 md:grid-cols-4" aria-label="Filter trades">
          <div className="col-span-2 md:col-span-1">
            <Input label="Symbol" name="q" defaultValue={filter.symbol} placeholder="SPY, BTCUSD…" list="traded-symbols" autoComplete="off" />
            <datalist id="traded-symbols">
              {symbols.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <Select
            label="Result"
            name="result"
            defaultValue={filter.result ?? ""}
            options={[
              { value: "", label: "All" },
              { value: "win", label: "Wins" },
              { value: "loss", label: "Losses" },
              { value: "open", label: "Open" },
            ]}
          />
          <Select
            label="Side"
            name="side"
            defaultValue={filter.side ?? ""}
            options={[
              { value: "", label: "Both" },
              { value: "long", label: "Long" },
              { value: "short", label: "Short" },
            ]}
          />
          <Select
            label="Playbook"
            name="playbook"
            defaultValue={filter.playbook ?? ""}
            options={[
              { value: "", label: "Any" },
              { value: "none", label: "No playbook" },
              ...playbooks.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Select
            label="Tag"
            name="tag"
            defaultValue={filter.tag ?? ""}
            options={[{ value: "", label: "Any" }, ...tags.map((t) => ({ value: t, label: t }))]}
          />
          <Select
            label="Mistake"
            name="mistake"
            defaultValue={filter.mistake ?? ""}
            options={[{ value: "", label: "Any" }, ...mistakes.map((m) => ({ value: m, label: m }))]}
          />
          <Input label="From" name="from" type="date" defaultValue={filter.from} />
          <Input label="To" name="to" type="date" defaultValue={filter.to} />
          <div className="col-span-2 flex gap-2 md:col-span-4">
            <Button type="submit" variant="secondary">Apply</Button>
            {filtered && (
              <Link href="/trades" className="inline-flex h-10 items-center rounded-md px-3 text-sm text-muted hover:text-fg">
                Clear
              </Link>
            )}
          </div>
        </form>
      </Card>

      <p className="text-sm text-muted" aria-live="polite">
        {trades.length} trade{trades.length === 1 ? "" : "s"}
        {filtered ? ` match${trades.length === 1 ? "es" : ""} your filters` : ` in ${account.name}`}
      </p>

      {trades.length === 0 ? (
        <Card>
          {filtered ? (
            <EmptyState icon={SearchX} title="No trades match" help="Try a wider date range or clear the filters." />
          ) : (
            <EmptyState
              icon={Inbox}
              title="No trades yet"
              help={`Upload a statement or connect ${account.name} and your trades will show up here.`}
              action={
                <Link href="/import" className={buttonClasses()}>
                  <Upload aria-hidden className="size-4" />
                  Import trades
                </Link>
              }
            />
          )}
        </Card>
      ) : (
        <>
          <BulkBar playbooks={playbooks} tags={tags} mistakes={mistakes} />
          <TradeRows trades={trades} account={account} />
        </>
      )}
    </div>
  );
}

export default function TradesPage({ searchParams }: PageProps<"/trades">) {
  return (
    <Page>
      <PageHeader title="Trades" description="Every round trip, grouped from your fills." />
      <Suspense fallback={<PageSkeleton />}>
        <TradesBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
