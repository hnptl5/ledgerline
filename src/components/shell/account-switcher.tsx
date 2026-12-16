"use client";

import { useTransition } from "react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { Check, ChevronsUpDown, Loader2, Plus } from "lucide-react";
import { setActiveAccount } from "@/app/actions";
import type { BrokerAccount } from "@/lib/domain/types";

const CONNECTOR_LABEL: Record<BrokerAccount["connector"], string> = {
  delta_india: "Delta Exchange India",
  schwab: "Schwab / thinkorswim",
  tos_csv: "thinkorswim CSV",
  robinhood_csv: "Robinhood",
};

export function AccountSwitcher({ accounts, activeId }: { accounts: BrokerAccount[]; activeId: string }) {
  const [pending, start] = useTransition();
  const active = accounts.find((a) => a.id === activeId) ?? accounts[0];

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex h-10 min-w-0 max-w-64 items-center gap-2 rounded-md border border-border bg-surface-raised px-3 text-left text-sm hover:border-border-input"
        aria-label={`Account: ${active.name}, ${active.currency}. Change account`}
      >
        <span className="truncate font-semibold text-fg">{active.name}</span>
        <span className="shrink-0 text-xs text-muted">{active.currency}</span>
        {pending ? (
          <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-muted" />
        ) : (
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted" />
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          className="z-50 min-w-64 rounded-md border border-border bg-surface-raised p-1 shadow-pop"
        >
          <DropdownMenu.Label className="px-2 py-1.5 text-xs text-subtle">Broker accounts</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={active.id}
            onValueChange={(id) => start(() => setActiveAccount(id))}
          >
            {accounts.map((a) => (
              <DropdownMenu.RadioItem
                key={a.id}
                value={a.id}
                className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm text-fg outline-none data-[highlighted]:bg-surface"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{a.name}</span>
                  <span className="text-xs text-muted">
                    {CONNECTOR_LABEL[a.connector]} · {a.currency}
                  </span>
                </span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden className="size-4 text-accent" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Link
              href="/settings"
              className="flex items-center gap-2 rounded-sm px-2 py-2 text-sm text-muted outline-none data-[highlighted]:bg-surface data-[highlighted]:text-fg"
            >
              <Plus aria-hidden className="size-4" />
              Add a broker account
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
