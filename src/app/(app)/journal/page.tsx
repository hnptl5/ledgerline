import { NotebookPen } from "lucide-react";
import { Page, PageHeader } from "@/components/shell/page";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata = { title: "Journal · Ledgerline" };

export default function JournalPage() {
  return (
    <Page>
      <PageHeader title="Journal" description="One page per trading day: your plan, your review, your rules." />
      <ComingSoon
        icon={NotebookPen}
        title="Daily journal is next on the list"
        help="Write a pre-market plan, tick off your rules (like your EMA first-hour checklist) and review the day next to its trades."
      />
    </Page>
  );
}
