"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  LayoutDashboard,
  ListOrdered,
  NotebookPen,
  Settings,
  Target,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

export const NAV: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/trades", label: "Trades", icon: ListOrdered },
  { href: "/journal", label: "Journal", icon: NotebookPen },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/reports", label: "Reports", icon: ChartColumn },
  { href: "/playbooks", label: "Playbooks", icon: BookOpen },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/import", label: "Import", icon: Upload },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The current path is only known at request time, so the highlighted list
 * streams in; until then the same links show without a highlight (this keeps
 * pages prerenderable).
 */
export function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavList pathname="" onNavigate={onNavigate} />}>
      <ActiveNavList onNavigate={onNavigate} />
    </Suspense>
  );
}

function ActiveNavList({ onNavigate }: { onNavigate?: () => void }) {
  return <NavList pathname={usePathname()} onNavigate={onNavigate} />;
}

function NavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              title={label}
              className={cn(
                "flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors collapsed:justify-center collapsed:px-0",
                active ? "bg-accent-soft text-fg font-semibold" : "text-muted hover:bg-surface-raised hover:text-fg",
              )}
            >
              <Icon aria-hidden className={cn("size-4 shrink-0", active ? "text-accent" : "")} />
              <span className="collapsed:sr-only">{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 px-3 text-base font-semibold text-fg collapsed:px-0" aria-label="Ledgerline home">
      <span aria-hidden className="grid size-7 place-items-center rounded-md bg-accent text-on-accent text-sm font-bold">
        L
      </span>
      <span className="collapsed:hidden">Ledgerline</span>
    </Link>
  );
}

/** Maker's credit, shown quietly at the bottom of the menu and the sign-in page. */
export function Credit({ className = "" }: { className?: string }) {
  return (
    <p className={`px-3 text-xs text-muted ${className}`}>
      Built by{" "}
      <a
        href="https://hknextgens.com"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-fg underline-offset-4 hover:underline"
      >
        HK NextGens
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </p>
  );
}
