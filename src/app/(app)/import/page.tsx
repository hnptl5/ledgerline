import { Suspense } from "react";
import { FileClock, KeyRound } from "lucide-react";
import { Page, PageHeader, PageSkeleton } from "@/components/shell/page";
import { Badge, Card } from "@/components/ui/display";
import { Banner, EmptyState } from "@/components/ui/feedback";
import { getActiveAccount } from "@/lib/session";
import { listImports } from "@/lib/data/store";
import { fmtDateTime, zoneLabel } from "@/lib/display";
import { ImportForm } from "./import-form";

export const metadata = { title: "Import · Ledgerline" };

async function ImportBody() {
  const { account } = await getActiveAccount();
  const imports = await listImports(account.id);
  const zone = account.timeZone;
  const csvReady = account.connector === "schwab" || account.connector === "tos_csv";

  return (
    <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
      <div className="flex min-w-0 flex-col gap-6">
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg text-fg">Upload a CSV</h2>
            <Badge tone="outline">{account.name}</Badge>
          </div>
          {csvReady ? (
            <ImportForm />
          ) : (
            <Banner tone="info">
              CSV upload for {account.name} comes with the Delta connector. For now, switch to your thinkorswim account
              in the header to upload a statement.
            </Banner>
          )}
        </Card>
        <Card className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <KeyRound aria-hidden className="size-4 text-muted" />
            <h2 className="text-lg text-fg">Automatic sync</h2>
            <Badge tone="warning">Coming next</Badge>
          </div>
          <p className="text-sm text-muted">
            {account.connector === "delta_india"
              ? "Connect a read-only Delta India API key and new fills arrive every 15 minutes."
              : "Connect Schwab once and new trades arrive on their own. Schwab asks you to log in again every 7 days."}
          </p>
        </Card>
      </div>

      <Card className="flex flex-col gap-3 p-0 md:p-0">
        <h2 className="px-4 pt-4 text-lg text-fg md:px-5 md:pt-5">Import history</h2>
        {imports.length === 0 ? (
          <EmptyState icon={FileClock} title="No imports yet" help="Each upload or sync shows up here with what it added." />
        ) : (
          <ul className="flex flex-col">
            {imports.map((i) => (
              <li key={i.id} className="flex flex-col gap-1 border-t border-border px-4 py-3 md:px-5">
                <span className="break-words text-sm text-fg">{i.fileName ?? "API sync"}</span>
                <span className="text-xs text-subtle num">
                  {fmtDateTime(i.at, zone)} {zoneLabel(zone)}
                </span>
                <p className="text-xs text-muted">
                  {i.fillsAdded} new of {i.fillsFound} fills{i.duplicates ? ` · ${i.duplicates} already had` : ""}
                  {i.warnings.length ? ` · ${i.warnings.length} warning${i.warnings.length > 1 ? "s" : ""}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function ImportPage() {
  return (
    <Page>
      <PageHeader title="Import" description="Bring trades in from your brokers." />
      <Suspense fallback={<PageSkeleton rows={1} />}>
        <ImportBody />
      </Suspense>
    </Page>
  );
}
