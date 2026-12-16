"use client";

import type { ReactNode } from "react";
import { Dialog as RDialog, Tabs as RTabs, Tooltip as RTooltip } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

/* Tooltip --------------------------------------------------------------- */

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Provider delayDuration={300}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content
            sideOffset={6}
            className="z-50 rounded-sm bg-surface-raised px-2 py-1 text-xs text-fg shadow-pop border border-border"
          >
            {content}
          </RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}

/* Tabs ------------------------------------------------------------------ */

export function Tabs({
  tabs,
  defaultValue,
  label,
}: {
  tabs: { value: string; label: string; content: ReactNode }[];
  defaultValue?: string;
  label: string;
}) {
  return (
    <RTabs.Root defaultValue={defaultValue ?? tabs[0]?.value}>
      <RTabs.List aria-label={label} className="flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <RTabs.Trigger
            key={t.value}
            value={t.value}
            className={cn(
              "-mb-px h-10 border-b-2 border-transparent px-3 text-sm text-muted hover:text-fg",
              "data-[state=active]:border-accent data-[state=active]:text-fg",
            )}
          >
            {t.label}
          </RTabs.Trigger>
        ))}
      </RTabs.List>
      {tabs.map((t) => (
        <RTabs.Content key={t.value} value={t.value} className="pt-4">
          {t.content}
        </RTabs.Content>
      ))}
    </RTabs.Root>
  );
}

/* Dialog & Sheet -------------------------------------------------------- */

type DialogProps = {
  trigger: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  side?: "center" | "right";
  /** "wide" for images and other large content (centre only). */
  size?: "md" | "wide";
};

export function Dialog({ trigger, title, description, children, side = "center", size = "md" }: DialogProps) {
  return (
    <RDialog.Root>
      <RDialog.Trigger asChild>{trigger}</RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-surface-sunken/80" />
        <RDialog.Content
          className={cn(
            "fixed z-50 flex flex-col gap-4 border border-border bg-surface-raised p-5 shadow-pop",
            side === "center"
              ? cn(
                  "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg",
                  size === "wide" ? "max-h-[94vh] w-[min(96vw,90rem)] overflow-auto" : "w-[min(92vw,30rem)]",
                )
              : "inset-y-0 right-0 w-full md:w-[30rem] md:rounded-l-lg",
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <RDialog.Title className="text-lg text-fg">{title}</RDialog.Title>
              {description ? (
                <RDialog.Description className="text-sm text-muted">{description}</RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{title}</RDialog.Description>
              )}
            </div>
            <RDialog.Close
              aria-label="Close"
              className="grid size-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-fg"
            >
              <X aria-hidden className="size-4" />
            </RDialog.Close>
          </div>
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export const DialogClose = RDialog.Close;
