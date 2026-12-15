import { Suspense } from "react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Badge, Card } from "@/components/ui/display";
import { listAccounts, hasSampleData } from "@/lib/data/store";
import { getActiveAccount } from "@/lib/session";
import { ClearSampleButton } from "./clear-sample";

export const metadata = { title: "Settings · Ledgerline" };

const CONNECTOR: Record<string, string> = {
  delta_india: "Delta Exchange India · API sync (coming next)",
  schwab: "Schwab / thinkorswim · CSV now, API sync coming",
  tos_csv: "thinkorswim · CSV upload",
};

async function SettingsBody() {
  const { account: active } = await getActiveAccount();
  const accounts = await listAccounts();
  const samples = await Promise.all(accounts.map((a) => hasSampleData(a.id)));

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-1 p-0 md:p-0">
        <div className="px-4 pt-4 md:px-5">
          <h2 className="text-lg text-fg">Broker accounts</h2>
          <p className="text-sm text-muted">Each account keeps its own currency and stats. More brokers can be added later.</p>
        </div>
        <ul className="mt-2">
          {accounts.map((a, i) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 md:px-5">
              <div className="flex min-w-0 flex-col">
                <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                  {a.name}
                  {a.id === active.id && <Badge tone="accent">Showing</Badge>}
                </span>
                <span className="text-xs text-muted">
                  {CONNECTOR[a.connector]} · {a.currency} · statement times in {a.timeZone}
                </span>
              </div>
              {samples[i] && a.id === active.id && <ClearSampleButton name={a.name} />}
              {samples[i] && a.id !== active.id && <span className="text-xs text-subtle">Has sample trades</span>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Page>
      <PageHeader title="Settings" description="Accounts, sample data and preferences." />
      <Suspense fallback={<PageSkeleton rows={1} />}>
        <SettingsBody />
      </Suspense>
    </Page>
  );
}
