"use client";

import { useState, useTransition, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { saveMistakes } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, Tag } from "@/components/ui/display";
import { Input } from "@/components/ui/form";
import { COMMON_MISTAKES } from "@/lib/domain/types";

/** Mistakes on this trade: pick from common ones or type your own. Saved on each change. */
export function MistakesCard({ tradeKey, initial, used }: { tradeKey: string; initial: string[]; used: string[] }) {
  const [list, setList] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();

  function commit(next: string[]) {
    setList(next);
    start(() => saveMistakes(tradeKey, next));
  }

  function add(m = draft) {
    const v = m.trim();
    if (v && !list.includes(v)) commit([...list, v]);
    setDraft("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  const offer = [...new Set([...used, ...COMMON_MISTAKES])].filter((m) => !list.includes(m)).slice(0, 12);

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg text-fg">Mistakes</h2>
        {pending && <span className="text-xs text-subtle">Saving…</span>}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-live="polite">
        {list.length === 0 && <p className="text-sm text-subtle">None logged. Be honest: Reports shows what each one costs you.</p>}
        {list.map((m) => (
          <Tag key={m} name={m} onRemove={() => commit(list.filter((x) => x !== m))} />
        ))}
      </div>
      {offer.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-subtle">Common:</span>
          {offer.map((m) => (
            <button
              suppressHydrationWarning
              key={m}
              type="button"
              onClick={() => add(m)}
              className="rounded-sm border border-dashed border-border px-2 py-0.5 text-xs text-muted hover:border-border-input hover:text-fg"
            >
              + {m}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input label="Add your own" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} placeholder="e.g. Traded the news" maxLength={60} />
        </div>
        <Button variant="secondary" onClick={() => add()} disabled={!draft.trim()} icon={<Plus aria-hidden className="size-4" />}>
          Add
        </Button>
      </div>
    </Card>
  );
}
