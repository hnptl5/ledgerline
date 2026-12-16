import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { shiftDay, shiftMonth } from "@/components/shell/month-nav";
import { Card, PnL } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/form";
import { Button, buttonClasses } from "@/components/ui/button";
import { getActiveAccount } from "@/lib/session";
import { listPlaybooks, listTags, listTrades, type JournaledTrade, type TradeFilter } from "@/lib/data/store";
import { computeStats, localDate } from "@/lib/domain/stats";
import { rSummary, streaks } from "@/lib/domain/reports";
import { displayZone } from "@/lib/display";
import { formatMoney, type Currency } from "@/lib/format";
import { RValue, pct } from "../r-value";

export const metadata = { title: "Compare · Ledgerline" };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const isDay = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

interface Side {
  from?: string;
  to?: string;
  side?: "long" | "short";
  playbook?: string;
  tag?: string;
  symbol?: string;
}

function readSide(sp: Params, p: "a" | "b"): Side {
  return {
    from: isDay(one(sp[`${p}_from`])),
    to: isDay(one(sp[`${p}_to`])),
    side: (["long", "short"] as const).find((s) => s === one(sp[`${p}_side`])),
    playbook: one(sp[`${p}_playbook`]),
    tag: one(sp[`${p}_tag`]),
    symbol: one(sp[`${p}_symbol`])?.slice(0, 40),
  };
}

function href(a: Side, b: Side) {
  const q = new URLSearchParams();
  for (const [p, s] of [["a", a], ["b", b]] as const)
    for (const [k, v] of Object.entries(s)) if (v) q.set(`${p}_${k}`, v);
  return `/reports/compare?${q}`;
}

const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function describe(s: Side, playbookName: (id: string) => string): string {
  const parts: string[] = [];
  if (s.from || s.to) parts.push(`${s.from ? dayLabel(s.from) : "Start"} – ${s.to ? dayLabel(s.to) : "today"}`);
  else parts.push("All dates");
  if (s.side) parts.push(s.side === "long" ? "Longs" : "Shorts");
  if (s.playbook) parts.push(s.playbook === "none" ? "No playbook" : playbookName(s.playbook));
  if (s.tag) parts.push(`#${s.tag}`);
  if (s.symbol) parts.push(s.symbol.toUpperCase());
  return parts.join(" · ");
}

function pick(all: JournaledTrade[], s: Side, zone: string) {
  return all.filter((t) => {
    if (!t.closedAt) return false;
    const d = localDate(t.closedAt, zone);
    return (!s.from || d >= s.from) && (!s.to || d <= s.to);
  });
}

type Kind = "pnl" | "money" | "pct" | "count" | "r" | "ratio";
interface Row {
  label: string;
  a: number | null;
  b: number | null;
  kind: Kind;
  note?: string;
}

function show(v: number | null, kind: Kind, cur: Currency): ReactNode {
  if (v == null) return <span className="text-subtle">—</span>;
  switch (kind) {
    case "pnl":
      return <PnL amount={v} currency={cur} />;
    case "money":
      return <span className="num">{formatMoney(v, cur)}</span>;
    case "pct":
      return <span className="num">{pct(v)}</span>;
    case "r":
      return <RValue r={v} />;
    case "ratio":
      return <span className="num">{v.toFixed(2)}</span>;
    default:
      return <span className="num">{v}</span>;
  }
}

function diff(r: Row, cur: Currency): ReactNode {
  if (r.a == null || r.b == null || r.kind === "count" || r.kind === "money") return <span className="text-subtle">—</span>;
  const d = r.b - r.a;
  if (r.kind === "pnl") return <PnL amount={d} currency={cur} />;
  if (r.kind === "r") return <RValue r={d} />;
  if (r.kind === "pct") {
    const pts = Math.round(d * 100);
    return <span className="num text-muted">{pts > 0 ? "+" : pts < 0 ? "−" : ""}{Math.abs(pts)} pts</span>;
  }
  return <span className="num text-muted">{d > 0 ? "+" : d < 0 ? "−" : ""}{Math.abs(d).toFixed(2)}</span>;
}

function SideFields({ p, title, s, playbooks, tags }: { p: "a" | "b"; title: string; s: Side; playbooks: { id: string; name: string }[]; tags: string[] }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-1 text-base font-semibold text-fg">{title}</legend>
      <div className="grid grid-cols-2 gap-3">
        <Input label="From" name={`${p}_from`} type="date" defaultValue={s.from} hint="Closed on or after" />
        <Input label="To" name={`${p}_to`} type="date" defaultValue={s.to} />
        <Select
          label="Side"
          name={`${p}_side`}
          defaultValue={s.side ?? ""}
          options={[{ value: "", label: "Both" }, { value: "long", label: "Long" }, { value: "short", label: "Short" }]}
        />
        <Input label="Symbol" name={`${p}_symbol`} defaultValue={s.symbol} placeholder="Any" maxLength={40} />
        <Select
          label="Playbook"
          name={`${p}_playbook`}
          defaultValue={s.playbook ?? ""}
          options={[{ value: "", label: "Any" }, { value: "none", label: "No playbook" }, ...playbooks.map((x) => ({ value: x.id, label: x.name }))]}
        />
        <Select label="Tag" name={`${p}_tag`} defaultValue={s.tag ?? ""} options={[{ value: "", label: "Any" }, ...tags.map((t) => ({ value: t, label: t }))]} />
      </div>
    </fieldset>
  );
}

async function CompareBody({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const { account } = await getActiveAccount();
  const zone = displayZone(account);
  const cur = account.currency;
  const today = localDate(new Date().toISOString(), zone);
  const month = today.slice(0, 7);

  const presets = [
    {
      label: "Last 30 days vs the 30 before",
      a: { from: shiftDay(today, -59), to: shiftDay(today, -30) },
      b: { from: shiftDay(today, -29), to: today },
    },
    {
      label: "This month vs last month",
      a: { from: `${shiftMonth(month, -1)}-01`, to: shiftDay(`${month}-01`, -1) },
      b: { from: `${month}-01`, to: today },
    },
    { label: "Longs vs shorts", a: { side: "long" as const }, b: { side: "short" as const } },
  ];

  const given = Object.keys(sp).some((k) => /^[ab]_/.test(k));
  const a = given ? readSide(sp, "a") : presets[0].a;
  const b = given ? readSide(sp, "b") : presets[0].b;

  const filterOf = (s: Side): TradeFilter => ({ side: s.side, playbook: s.playbook, tag: s.tag, symbol: s.symbol });
  const [ta, tb, playbooks, activePlaybooks, tags] = await Promise.all([
    listTrades(account.id, filterOf(a)),
    listTrades(account.id, filterOf(b)),
    listPlaybooks(true),
    listPlaybooks(),
    listTags(account.id),
  ]);
  const A = pick(ta, a, zone), B = pick(tb, b, zone);
  const [sa, sb] = [computeStats(A), computeStats(B)];
  const [ra, rb] = [rSummary(A), rSummary(B)];
  const [ka, kb] = [streaks(A, zone), streaks(B, zone)];
  const name = (id: string) => playbooks.find((p) => p.id === id)?.name ?? "Removed playbook";

  const rows: Row[] = [
    { label: "Closed trades", a: sa.trades, b: sb.trades, kind: "count" },
    { label: "Net P&L", a: sa.trades ? sa.netPnl : null, b: sb.trades ? sb.netPnl : null, kind: "pnl", note: "After fees and funding" },
    { label: "Win rate", a: sa.winRate, b: sb.winRate, kind: "pct" },
    { label: "Average win", a: sa.avgWin, b: sb.avgWin, kind: "pnl" },
    { label: "Average loss", a: sa.avgLoss, b: sb.avgLoss, kind: "pnl" },
    { label: "Profit factor", a: sa.profitFactor, b: sb.profitFactor, kind: "ratio", note: "Gross wins ÷ gross losses" },
    { label: "Per trade", a: sa.expectancy, b: sb.expectancy, kind: "pnl", note: "Average net P&L" },
    { label: "Biggest drawdown", a: sa.trades ? sa.maxDrawdown : null, b: sb.trades ? sb.maxDrawdown : null, kind: "pnl", note: "Peak to low, trade by trade" },
    { label: "Fees", a: sa.trades ? sa.fees : null, b: sb.trades ? sb.fees : null, kind: "money" },
    { label: "Average R", a: ra.avgR, b: rb.avgR, kind: "r", note: "Trades with a planned stop" },
    { label: "Longest losing run", a: sa.trades ? ka.longestLoss : null, b: sb.trades ? kb.longestLoss : null, kind: "count" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Quick comparisons" className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <Link key={p.label} href={href(p.a, p.b)} className={buttonClasses("secondary", "sm")}>
            {p.label}
          </Link>
        ))}
      </nav>

      <Card>
        <form suppressHydrationWarning method="get" className="flex flex-col gap-5" aria-label="Choose what to compare">
          <div className="grid gap-6 lg:grid-cols-2">
            <SideFields p="a" title="A" s={a} playbooks={activePlaybooks} tags={tags} />
            <SideFields p="b" title="B" s={b} playbooks={activePlaybooks} tags={tags} />
          </div>
          <div>
            <Button type="submit">Compare</Button>
          </div>
        </form>
      </Card>

      <Card className="p-0 md:p-0">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <caption className="sr-only">A compared with B. Difference is B minus A.</caption>
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-border align-bottom">
                <th scope="col" className="px-4 py-3 font-medium md:px-5">Measure</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  <span className="block text-fg">A</span>
                  <span className="block font-normal">{describe(a, name)}</span>
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  <span className="block text-fg">B</span>
                  <span className="block font-normal">{describe(b, name)}</span>
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium md:px-5">B − A</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b border-border last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal md:px-5">
                    <span className="text-fg">{r.label}</span>
                    {r.note && <span className="block text-xs text-subtle">{r.note}</span>}
                  </th>
                  <td className="px-4 py-3 text-right">{show(r.a, r.kind, cur)}</td>
                  <td className="px-4 py-3 text-right">{show(r.b, r.kind, cur)}</td>
                  <td className="px-4 py-3 text-right md:px-5">{diff(r, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {(sa.trades === 0 || sb.trades === 0) && (
        <p className="text-sm text-muted">
          {sa.trades === 0 && sb.trades === 0 ? "Neither side has" : sa.trades === 0 ? "A has" : "B has"} no closed trades. Widen its dates or clear a
          filter.
        </p>
      )}
    </div>
  );
}

export default function ComparePage({ searchParams }: PageProps<"/reports/compare">) {
  return (
    <Page>
      <Link href="/reports" className="inline-flex w-fit items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft aria-hidden className="size-4" /> Reports
      </Link>
      <PageHeader title="Compare" description="Put two periods, setups or sides next to each other." />
      <Suspense fallback={<PageSkeleton rows={2} />}>
        <CompareBody searchParams={searchParams} />
      </Suspense>
    </Page>
  );
}
