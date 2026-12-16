import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/format";

export type DayResult = { date: string; pnl: number; trades: number };

/** +84, −1.2k, +12k: fits a phone-width day cell. Full value is in the aria-label. */
function shortAmount(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  const a = Math.abs(n);
  const body = a >= 1e5 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${(a / 1e3).toFixed(1).replace(/\.0$/, "")}k` : `${Math.round(a)}`;
  return sign + body;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Month grid of daily net P&L. `month` is "YYYY-MM". Each day opens its journal page. */
export function CalendarMonth({
  month,
  days,
  currency,
  today,
  compact,
}: {
  month: string;
  days: DayResult[];
  currency: Currency;
  today?: string;
  compact?: boolean;
}) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <section aria-label={`P&L calendar, ${title}`}>
      <div className="grid grid-cols-7 gap-1 text-xs text-subtle">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-1 pb-1">
            {compact ? d[0] : d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, i) => {
          if (day === null) return <div key={i} aria-hidden />;
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const r = byDate.get(date);
          const weekend = i % 7 >= 5;
          const label = r
            ? `${date}, ${formatMoney(r.pnl, currency, { sign: true })}, ${r.trades} trade${r.trades === 1 ? "" : "s"}`
            : `${date}, no trades`;
          return (
            <Link
              key={i}
              href={`/journal/${date}`}
              aria-label={`${label}. Open journal`}
              className={cn(
                "flex flex-col items-start justify-between rounded-md border text-left",
                compact ? "p-1" : "p-1.5",
                compact ? "h-12" : "h-20 md:h-24",
                r && r.pnl > 0 && "border-profit-soft bg-profit-soft",
                r && r.pnl < 0 && "border-loss-soft bg-loss-soft",
                r && r.pnl === 0 && "border-border bg-surface-raised",
                !r && (weekend ? "border-transparent bg-surface-sunken" : "border-border bg-surface"),
                date === today && "ring-2 ring-accent",
                "hover:border-border-input",
              )}
            >
              <span className={cn("text-xs", weekend && !r ? "text-subtle" : "text-muted")}>{day}</span>
              {r && (
                <span className="flex w-full flex-col">
                  <span className={cn("num truncate text-xs font-semibold", r.pnl > 0 ? "text-profit" : r.pnl < 0 ? "text-loss" : "text-muted")}>
                    <span className={compact ? "" : "md:hidden"}>{shortAmount(r.pnl)}</span>
                    {!compact && <span className="hidden md:inline">{formatMoney(r.pnl, currency, { sign: true })}</span>}
                  </span>
                  {!compact && <span className="hidden text-xs text-subtle md:inline">{r.trades} trade{r.trades === 1 ? "" : "s"}</span>}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
