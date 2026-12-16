import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** "2026-12" shifted by `by` months. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "2026-12-14" shifted by `by` days. */
export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

export function monthTitle(month: string): string {
  return new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

/** The month in `?month=`, or the fallback. */
export function pickMonth(value: string | string[] | undefined, fallback: string): string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : fallback;
}

const step = "grid size-10 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg";

/** ‹ Month Year › with links to `${path}?month=`. */
export function MonthNav({ month, path }: { month: string; path: string }) {
  return (
    <div className="flex items-center gap-1">
      <Link href={`${path}?month=${shiftMonth(month, -1)}`} aria-label="Previous month" className={step}>
        <ChevronLeft aria-hidden className="size-5" />
      </Link>
      <h2 className="min-w-40 text-center text-lg text-fg" aria-live="polite">
        {monthTitle(month)}
      </h2>
      <Link href={`${path}?month=${shiftMonth(month, 1)}`} aria-label="Next month" className={step}>
        <ChevronRight aria-hidden className="size-5" />
      </Link>
    </div>
  );
}
