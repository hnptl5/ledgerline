"use client";

import { useState } from "react";
import { Dialog as RDialog } from "radix-ui";
import { Menu, X } from "lucide-react";
import { Brand, Credit, NavLinks } from "./nav";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <RDialog.Root open={open} onOpenChange={setOpen}>
      <RDialog.Trigger
        aria-label="Open menu"
        className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg lg:hidden"
      >
        <Menu aria-hidden className="size-5" />
      </RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-surface-sunken/80" />
        <RDialog.Content className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col gap-4 border-r border-border bg-surface p-3 shadow-pop">
          <RDialog.Title className="sr-only">Menu</RDialog.Title>
          <RDialog.Description className="sr-only">Go to a section of Ledgerline</RDialog.Description>
          <div className="flex items-center justify-between pt-1">
            <Brand />
            <RDialog.Close
              aria-label="Close menu"
              className="grid size-10 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
            >
              <X aria-hidden className="size-5" />
            </RDialog.Close>
          </div>
          <nav aria-label="Main">
            <NavLinks onNavigate={() => setOpen(false)} />
          </nav>
          <Credit className="mt-auto pb-1" />
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
