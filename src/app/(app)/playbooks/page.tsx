import { BookOpen } from "lucide-react";
import { Page, PageHeader } from "@/components/shell/page";
import { ComingSoon } from "@/components/shell/coming-soon";

export const metadata = { title: "Playbooks · Ledgerline" };

export default function PlaybooksPage() {
  return (
    <Page>
      <PageHeader title="Playbooks" description="Your setups, their rules, and how each one performs." />
      <ComingSoon
        icon={BookOpen}
        title="Playbooks are coming"
        help="Describe a setup once, link trades to it, and see its win rate and expectancy on their own."
      />
    </Page>
  );
}
