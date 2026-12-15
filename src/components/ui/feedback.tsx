import type { ReactNode } from "react";
import { AlertTriangle, Info, OctagonAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./button";

export function EmptyState({
  icon: Icon,
  title,
  help,
  action,
}: {
  icon: LucideIcon;
  title: string;
  help?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-pill bg-surface-raised text-muted">
        <Icon aria-hidden className="size-6" />
      </span>
      <p className="text-base font-semibold text-fg">{title}</p>
      {help && <p className="max-w-sm text-sm text-muted">{help}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-pill bg-loss-soft text-loss">
        <OctagonAlert aria-hidden className="size-6" />
      </span>
      <p className="text-base font-semibold text-fg">{title}</p>
      {detail && <p className="max-w-sm text-sm text-muted">{detail}</p>}
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

const bannerTones = {
  info: { cls: "bg-accent-soft text-fg border-accent", icon: Info, iconCls: "text-accent" },
  warning: { cls: "bg-warning-soft text-fg border-warning", icon: AlertTriangle, iconCls: "text-warning" },
  danger: { cls: "bg-loss-soft text-fg border-loss", icon: OctagonAlert, iconCls: "text-loss" },
};

export function Banner({
  tone = "info",
  children,
  action,
}: {
  tone?: keyof typeof bannerTones;
  children: ReactNode;
  action?: ReactNode;
}) {
  const t = bannerTones[tone];
  const Icon = t.icon;
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex flex-wrap items-center gap-3 rounded-md border-l-4 px-4 py-3 text-sm", t.cls)}
    >
      <Icon aria-hidden className={cn("size-4 shrink-0", t.iconCls)} />
      <span className="flex-1 min-w-48">{children}</span>
      {action}
    </div>
  );
}
