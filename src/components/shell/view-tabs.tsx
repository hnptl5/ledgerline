import Link from "next/link";
import { cn } from "@/lib/cn";

const VIEWS = [
  { href: "/", label: "Overview" },
  { href: "/trades", label: "Trades" },
  { href: "/journal", label: "Journal" },
  { href: "/calendar", label: "Calendar" },
  { href: "/reports", label: "Reports" },
];

/** Underlined view tabs along the top of a page, with an optional control (the date range) on the right. */
export function ViewTabs({ current, children }: { current: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
      <nav aria-label="Views" className="-mb-px flex flex-wrap gap-1">
        {VIEWS.map((v) => (
          <Link
            key={v.href}
            href={v.href}
            aria-current={v.href === current ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-2.5 text-sm",
              v.href === current ? "border-accent font-semibold text-fg" : "border-transparent text-muted hover:text-fg",
            )}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      {children && <div className="pb-2">{children}</div>}
    </div>
  );
}
