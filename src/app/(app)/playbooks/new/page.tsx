import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Page, PageHeader } from "@/components/shell/page";
import { PlaybookForm } from "../playbook-form";

export const metadata = { title: "New playbook · Ledgerline" };

export default function NewPlaybookPage() {
  return (
    <Page>
      <Link href="/playbooks" className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg">
        <ArrowLeft aria-hidden className="size-4" /> Playbooks
      </Link>
      <PageHeader title="New playbook" description="Describe one setup. You can change it any time." />
      <div className="max-w-2xl">
        <PlaybookForm />
      </div>
    </Page>
  );
}
