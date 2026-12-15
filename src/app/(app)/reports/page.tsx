import { ChartColumn } from "lucide-react";
import { Page, PageHeader } from "@/components/shell/page";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata = { title: "Reports · Ledgerline" };

export default function ReportsPage() {
  return (
    <Page>
      <PageHeader title="Reports" description="Break your results down to find what works." />
      <ComingSoon
        icon={ChartColumn}
        title="Reports are coming"
        help="P&L by setup, tag, symbol, weekday, hour of day, holding time and days to expiry."
      />
    </Page>
  );
}
