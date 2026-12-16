"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { addTradingRule, removeTradingRule } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input } from "@/components/ui/form";
import type { TradingRule } from "@/lib/domain/types";

/** The user's rules: shared by every account and every day's checklist. */
export function RulesCard({ rules }: { rules: TradingRule[] }) {
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();

  function add(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    start(async () => {
      await addTradingRule(text);
      setDraft("");
    });
  }

  return (
    <Card id="rules" className="flex scroll-mt-20 flex-col gap-3">
      <div>
        <h2 className="text-lg text-fg">Your rules</h2>
        <p className="text-sm text-muted">The same checklist shows on every day. Removing a rule keeps past ticks.</p>
      </div>
      {rules.length === 0 ? (
        <p className="text-sm text-subtle">No rules yet. Start with the ones you break most.</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {rules.map((r, i) => (
            <li key={r.id} className="flex items-start gap-2 rounded-md px-1 py-1 hover:bg-surface-raised">
              <span className="w-5 shrink-0 pt-0.5 text-right text-xs text-subtle num">{i + 1}.</span>
              <span className="min-w-0 flex-1 text-sm text-fg">{r.text}</span>
              <button
                suppressHydrationWarning
                type="button"
                onClick={() => start(() => removeTradingRule(r.id))}
                aria-label={`Remove rule: ${r.text}`}
                className="grid size-7 shrink-0 place-items-center rounded-sm text-subtle hover:bg-surface-sunken hover:text-fg"
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <form suppressHydrationWarning onSubmit={add} className="flex items-end gap-2">
        <div className="flex-1">
          <Input label="New rule" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. No trades in the first 15 minutes" maxLength={200} />
        </div>
        <Button type="submit" variant="secondary" loading={pending} disabled={!draft.trim()} icon={<Plus aria-hidden className="size-4" />}>
          Add
        </Button>
      </form>
    </Card>
  );
}
