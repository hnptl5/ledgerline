import Link from "next/link";
import { cn } from "@/lib/cn";
import { localDate } from "@/lib/domain/stats";
import type { Trade } from "@/lib/domain/types";

export const RANGES = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "all", label: "All", days: Infinity },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];
export type Range = (typeof RANGES)[number];

/** The range named in `?range=`, or the page's default. */
export function pickRange(value: string | string[] | undefined, fallback: RangeKey): Range {
  return RANGES.find((r) => r.key === value) ?? RANGES.find((r) => r.key === fallback)!;
}

/** Closed trades whose close falls in the range, by local date in `zone`. */
export function closedInRange<T extends Trade>(trades: T[], range: Range, zone: string): T[] {
  const since = range.days === Infinity ? "" : localDate(new Date(Date.now() - (range.days - 1) * 86_400_000).toISOString(), zone);
  return trades.filter((t) => t.closedAt && localDate(t.closedAt, zone) >= since);
}

/** Segmented date-range links. The page's default range gets the bare path. */
export function RangePicker({ current, path, fallback }: { current: RangeKey; path: string; fallback: RangeKey }) {
  return (
    <nav aria-label="Date range" className="flex rounded-md border border-border bg-surface p-1">
      {RANGES.map((r) => (
        <Link
          key={r.key}
          href={r.key === fallback ? path : `${path}?range=${r.key}`}
          aria-current={r.key === current ? "page" : undefined}
          className={cn(
            "rounded-sm px-3 py-1 text-sm font-medium",
            r.key === current ? "bg-accent font-semibold text-on-accent" : "text-muted hover:text-fg",
          )}
        >
          {r.label}
        </Link>
      ))}
    </nav>
  );
}
