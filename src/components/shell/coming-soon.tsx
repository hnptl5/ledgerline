import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";

/** Placeholder for a screen that is routed but not built yet. */
export function ComingSoon({ icon, title, help }: { icon: LucideIcon; title: string; help: string }) {
  return (
    <Card>
      <EmptyState icon={icon} title={title} help={help} />
    </Card>
  );
}
