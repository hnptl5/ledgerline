import { cn } from "@/lib/cn";

/** An R-multiple with its sign, coloured like P&L. */
export function RValue({ r, className }: { r: number | null | undefined; className?: string }) {
  if (r == null) return <span className={cn("text-subtle", className)}>—</span>;
  const v = Math.round(r * 100) / 100;
  return (
    <span className={cn("num", v > 0 ? "text-profit" : v < 0 ? "text-loss" : "text-muted", className)}>
      {v > 0 ? "+" : v < 0 ? "−" : ""}
      {Math.abs(v).toFixed(2)}R
    </span>
  );
}

export const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);
