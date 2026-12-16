import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/format";
import type { Check } from "@/lib/domain/goals";

const WORD: Record<Check["status"], string> = { ok: "Within limit", near: "Close to limit", broken: "Limit broken", reached: "Goal reached" };

/**
 * One goal or limit as a bar. State is shown in words as well as colour:
 * accent = fine, warning = close, loss = broken, profit = goal reached.
 */
export function LimitMeter({ check, currency }: { check: Check; currency: Currency }) {
  const isCount = check.kind === "maxTradesPerDay";
  const fmt = (n: number) => (isCount ? String(n) : formatMoney(n, currency));
  const pct = Math.min(100, check.limit ? (check.value / check.limit) * 100 : 0);
  const word = check.kind === "dailyProfitGoal" && check.status === "ok" ? "In progress" : WORD[check.status];
  const tone =
    check.status === "broken" ? "bg-loss" : check.status === "near" ? "bg-warning" : check.status === "reached" ? "bg-profit" : "bg-accent";
  const text =
    check.status === "broken" ? "text-loss" : check.status === "near" ? "text-warning" : check.status === "reached" ? "text-profit" : "text-muted";
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-fg">{check.label}</span>
        <span className="text-muted num">
          {fmt(check.value)} <span className="text-subtle">of {fmt(check.limit)}</span>
        </span>
      </div>
      <div
        role="meter"
        aria-label={check.label}
        aria-valuemin={0}
        aria-valuemax={check.limit}
        aria-valuenow={Math.min(check.value, check.limit)}
        aria-valuetext={`${fmt(check.value)} of ${fmt(check.limit)}, ${word.toLowerCase()}`}
        className="h-2 overflow-hidden rounded-pill bg-surface-sunken"
      >
        <div className={cn("h-full rounded-pill", tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className={cn("text-xs", text)}>{word}</span>
    </div>
  );
}
