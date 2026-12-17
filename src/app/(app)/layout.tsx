import { Suspense } from "react";
import { Brand, Credit, NavLinks } from "@/components/shell/nav";
import { MobileNav } from "@/components/shell/mobile-nav";
import { AccountSwitcher } from "@/components/shell/account-switcher";
import { Skeleton } from "@/components/ui/display";
import { getActiveAccount } from "@/lib/session";
import { AutoSync } from "@/components/shell/auto-sync";
import { LogOut } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { signOut } from "@/app/actions";
import { SidebarToggle } from "@/components/shell/sidebar-toggle";
import { ThemeSwitch } from "@/components/shell/theme-switch";

async function HeaderAccount() {
  const { account, accounts } = await getActiveAccount();
  return <AccountSwitcher accounts={accounts} activeId={account.id} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen w-full">
      <a href="#content" className="sr-only-focusable rounded-md bg-accent px-3 py-2 text-sm font-semibold text-on-accent">
        Skip to content
      </a>
      <aside
        data-rail
        className="sticky top-0 hidden h-screen w-[var(--ll-layout-sidebar)] shrink-0 flex-col gap-6 border-r border-border bg-surface p-3 pt-4 transition-[width] duration-200 lg:flex collapsed:w-[var(--ll-layout-sidebar-collapsed)] collapsed:px-2"
      >
        <div className="flex items-center justify-between gap-1 collapsed:flex-col collapsed:items-center">
          <Brand />
          <SidebarToggle />
        </div>
        <nav aria-label="Main">
          <NavLinks />
        </nav>
        <Credit className="mt-auto pb-1 collapsed:hidden" />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[var(--ll-layout-header)] items-center gap-3 border-b border-border bg-bg/95 px-4 backdrop-blur md:px-6">
          <MobileNav />
          <Suspense fallback={<Skeleton className="h-10 w-48 rounded-md" />}>
            <HeaderAccount />
          </Suspense>
          <div className="ml-auto" />
          <ThemeSwitch />
          <form suppressHydrationWarning action={signOut}>
            <button suppressHydrationWarning type="submit" aria-label="Sign out" className={buttonClasses("ghost", "md", "px-3")}>
              <LogOut aria-hidden className="size-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </header>
        <Suspense fallback={null}>
          <AutoSync />
        </Suspense>
        <main id="content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
