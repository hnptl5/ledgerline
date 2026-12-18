import type { HTMLAttributes, ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/format";

/* Card ------------------------------------------------------------------ */

type CardProps = HTMLAttributes<HTMLDivElement> & {
  variant?: "default" | "raised" | "interactive";
  /** No inner padding: for tables, lists and split panels that run edge to edge. */
  flush?: boolean;
};

export function Card({ variant = "default", flush, className, ...rest }: CardProps) {
  return (
    <div
      className={cn(
        "relative min-w-0 rounded-lg border border-border",
        flush ? !/\boverflow-/.test(className ?? "") && "overflow-hidden" : "p-4 md:p-5",
        variant === "raised" ? "bg-surface-raised shadow-card" : "bg-surface",
        variant === "interactive" && "transition-colors hover:border-accent",
        className,
      )}
      {...rest}
    />
  );
}

/* PnL ------------------------------------------------------------------- */

type PnLProps = {
  amount: number;
  currency: Currency;
  size?: keyof typeof pnlSizes;
  showSign?: boolean;
  className?: string;
};

const pnlSizes = { inherit: "", sm: "text-sm", base: "text-base", lg: "text-lg", xl: "text-xl" } as const;

export function PnL({ amount, currency, size = "sm", showSign = true, className }: PnLProps) {
  const tone = amount > 0 ? "text-profit" : amount < 0 ? "text-loss" : "text-muted";
  const word = amount > 0 ? "profit" : amount < 0 ? "loss" : "break-even";
  return (
    <span className={cn("relative num whitespace-nowrap", pnlSizes[size], tone, className)}>
      {formatMoney(amount, currency, { sign: showSign })}
      <span className="sr-only"> {word}</span>
    </span>
  );
}

/* StatTile -------------------------------------------------------------- */

/** The small capitals label over a headline number (tiles, the dashboard strip and hero). */
export const statLabel = "text-xs font-semibold uppercase tracking-wider text-muted";
/** The headline number under a statLabel. */
export const statValue = "text-lg md:text-xl num font-semibold";

type StatTileProps = {
  label: string;
  value?: ReactNode;
  hint?: ReactNode;
  loading?: boolean;
  empty?: boolean;
};

export function StatTile({ label, value, hint, loading, empty }: StatTileProps) {
  return (
    <Card>
      <dl className="flex flex-col gap-1">
        <dt className={statLabel}>{label}</dt>
        <dd className={cn(statValue, "min-h-9")}>
          {loading ? (
            <Skeleton className="h-8 w-28" />
          ) : empty ? (
            <span className="text-subtle" title="No trades in this range">
              —
            </span>
          ) : (
            value
          )}
        </dd>
        {hint && !loading && <dd className="text-xs text-subtle">{hint}</dd>}
      </dl>
    </Card>
  );
}

/* StatStrip ------------------------------------------------------------- */

/** One joined panel of headline numbers, split by hairlines (2 across, 4 on wide screens). */
export function StatStrip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border xl:grid-cols-4">
      {children}
    </section>
  );
}

export function StripCell({ label, value, children }: { label: string; value: ReactNode; children?: ReactNode }) {
  return (
    <dl className="flex min-w-0 flex-col gap-1 bg-surface p-4 md:p-5">
      <dt className={statLabel}>{label}</dt>
      <dd className={cn(statValue, "text-fg")}>{value}</dd>
      {children && <dd className="text-xs text-subtle">{children}</dd>}
    </dl>
  );
}

/** Header cell look for data tables. */
export const tableHead = "text-xs font-semibold uppercase tracking-wider text-muted";

/* Badge / Tag ----------------------------------------------------------- */

type Tone = "neutral" | "accent" | "profit" | "loss" | "warning" | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-raised text-muted",
  accent: "bg-accent-soft text-accent",
  profit: "bg-profit-soft text-profit",
  loss: "bg-loss-soft text-loss",
  warning: "bg-warning-soft text-warning",
  outline: "border border-border text-muted",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-pill px-2.5 text-xs font-medium", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Tag({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span className="inline-flex h-6 max-w-48 items-center gap-1 rounded-sm border border-border bg-surface-raised pl-2 pr-1 text-xs text-fg">
      <span className="truncate" title={name}>
        {name}
      </span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove tag ${name}`}
          className="grid size-5 place-items-center rounded-sm text-muted hover:bg-surface hover:text-fg"
        >
          <X aria-hidden className="size-3" />
        </button>
      )}
    </span>
  );
}

/* Skeleton -------------------------------------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block animate-pulse rounded-sm bg-surface-raised", className)} />;
}
