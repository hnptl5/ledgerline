import { Suspense } from "react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Badge, Card } from "@/components/ui/display";
import { listAccounts, hasSampleData, listLabels } from "@/lib/data/store";
import { displayZone, zoneLabel } from "@/lib/display";
import { AccountForm, AddAccountForm } from "./account-form";
import { LabelManager } from "./label-manager";
import { getActiveAccount } from "@/lib/session";
import { requireUser } from "@/lib/auth/session";
import { signOut, signOutEverywhere } from "@/app/actions";
import { buttonClasses } from "@/components/ui/button";
import { ClearSampleButton } from "./clear-sample";

export const metadata = { title: "Settings · Ledgerline" };

const CONNECTOR: Record<string, string> = {
  delta_india: "Delta Exchange India · API sync or CSV",
  schwab: "Schwab / thinkorswim · CSV now, API sync once approved",
  tos_csv: "thinkorswim · CSV upload",
  robinhood_csv: "Robinhood · activity report CSV",
};

async function SettingsBody() {
  const { account: active } = await getActiveAccount();
  const accounts = await listAccounts();
  const samples = await Promise.all(accounts.map((a) => hasSampleData(a.id)));
  const user = await requireUser();
  const [tags, mistakes] = await Promise.all([
    listLabels("tags"),
    listLabels("mistakes"),
  ]);
  const brokerDefault = (a: (typeof accounts)[number]) =>
    zoneLabel(displayZone({ ...a, displayZone: undefined }));

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-1 p-0 md:p-0">
        <div className="px-4 pt-4 md:px-5">
          <h2 className="text-lg text-fg">Broker accounts</h2>
          <p className="text-sm text-muted">
            Each account keeps its own currency, stats and goals.
          </p>
        </div>
        <ul className="mt-2">
          {accounts.map((a, i) => (
            <li
              key={a.id}
              className="flex flex-col gap-3 border-t border-border px-4 py-4 md:px-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span className="flex items-center gap-2 text-sm font-semibold text-fg">
                    {a.name}
                    {a.id === active.id && <Badge tone="accent">Showing</Badge>}
                  </span>
                  <span className="text-xs text-muted">
                    {CONNECTOR[a.connector]} · {a.currency} · statements read as{" "}
                    {zoneLabel(a.timeZone)}
                  </span>
                </div>
                {samples[i] && a.id === active.id && (
                  <ClearSampleButton name={a.name} />
                )}
                {samples[i] && a.id !== active.id && (
                  <span className="text-xs text-subtle">Has sample trades</span>
                )}
              </div>
              <AccountForm account={a} defaultZoneLabel={brokerDefault(a)} />
            </li>
          ))}
        </ul>
      </Card>
      <Card className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg text-fg">Add an account</h2>
          <p className="text-sm text-muted">
            Another account with a broker Ledgerline supports, kept apart from
            the others.
          </p>
        </div>
        <AddAccountForm />
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <LabelManager kind="tags" labels={tags} />
        <LabelManager kind="mistakes" labels={mistakes} />
      </div>
      <Card className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg text-fg">Sign-in</h2>
          <p className="text-sm text-muted">
            Signed in as <span className="text-fg">{user.email}</span>. Sessions
            last 30 days.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <form suppressHydrationWarning action={signOut}>
            <button
              suppressHydrationWarning
              type="submit"
              className={buttonClasses("secondary", "md")}
            >
              Sign out
            </button>
          </form>
          <form suppressHydrationWarning action={signOutEverywhere}>
            <button
              suppressHydrationWarning
              type="submit"
              className={buttonClasses("ghost", "md")}
            >
              Sign out on every device
            </button>
          </form>
        </div>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Page>
      <PageHeader
        title="Settings"
        description="Accounts, time zones, tags and mistakes, and sign-in."
      />
      <Suspense fallback={<PageSkeleton rows={1} />}>
        <SettingsBody />
      </Suspense>
    </Page>
  );
}
