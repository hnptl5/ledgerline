import { Suspense } from "react";
import Link from "next/link";
import { BookOpen, Plus } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Card, PnL } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";
import { buttonClasses } from "@/components/ui/button";
import { getActiveAccount } from "@/lib/session";
import { listPlaybooks, listTrades } from "@/lib/data/store";
import { byPlaybook, type ReportRow } from "@/lib/domain/reports";

export const metadata = { title: "Playbooks · Ledgerline" };

function Numbers({ row, currency }: { row?: ReportRow; currency: "INR" | "USD" }) {
  if (!row) return <p className="text-sm text-subtle">No trades linked in this account yet.</p>;
  return (
    <dl className="grid grid-cols-3 gap-3">
      <div className="flex flex-col gap-0.5">
        <dt className="text-xs text-muted">Net P&L</dt>
        <dd><PnL amount={row.net} currency={currency} /></dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className="text-xs text-muted">Trades</dt>
        <dd className="text-sm text-fg num">{row.trades}</dd>
      </div>
      <div className="flex flex-col gap-0.5">
        <dt className="text-xs text-muted">Win rate</dt>
        <dd className="text-sm text-fg num">{row.winRate == null ? "—" : `${Math.round(row.winRate * 100)}%`}</dd>
      </div>
    </dl>
  );
}

async function PlaybooksBody() {
  const { account } = await getActiveAccount();
  const [playbooks, trades] = await Promise.all([listPlaybooks(), listTrades(account.id)]);
  const cur = account.currency;

  if (playbooks.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={BookOpen}
          title="No playbooks yet"
          help="Write down a setup you trade and what has to be true to take it. Then link trades to it and see how it really performs."
          action={
            <Link href="/playbooks/new" className={buttonClasses()}>
              <Plus aria-hidden className="size-4" /> New playbook
            </Link>
          }
        />
      </Card>
    );
  }

  const rows = new Map(byPlaybook(trades, new Map(playbooks.map((p) => [p.id, p.name]))).map((r) => [r.key, r]));
  const none = rows.get("￿");

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">Numbers are for {account.name}, all time, closed trades.</p>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {playbooks.map((p) => (
          <li key={p.id} className="min-w-0">
            <Link href={`/playbooks/${p.id}`} className="block h-full rounded-lg focus-visible:outline-2 focus-visible:outline-accent">
              <Card variant="interactive" className="flex h-full flex-col gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="truncate text-lg text-fg">{p.name}</h2>
                  <p className="line-clamp-2 text-sm text-muted">{p.description || `${p.criteria.length} entry criteria`}</p>
                </div>
                <div className="mt-auto">
                  <Numbers row={rows.get(p.id)} currency={cur} />
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
      {none && (
        <Card className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg text-fg">Not in a playbook</h2>
            <p className="text-sm text-muted">Trades you haven&apos;t linked to a setup. Open a trade to pick one.</p>
          </div>
          <Numbers row={none} currency={cur} />
        </Card>
      )}
    </div>
  );
}

export default function PlaybooksPage() {
  return (
    <Page>
      <PageHeader
        title="Playbooks"
        description="Your setups, what has to be true to take them, and how each one performs."
        actions={
          <Link href="/playbooks/new" className={buttonClasses()}>
            <Plus aria-hidden className="size-4" /> New playbook
          </Link>
        }
      />
      <Suspense fallback={<PageSkeleton rows={1} />}>
        <PlaybooksBody />
      </Suspense>
    </Page>
  );
}
