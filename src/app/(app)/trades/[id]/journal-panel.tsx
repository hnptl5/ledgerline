"use client";

import { useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { Check, Plus } from "lucide-react";
import { saveNotes, savePlan, saveTags } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card, Tag } from "@/components/ui/display";
import { Input, Textarea } from "@/components/ui/form";

function Saved({ show }: { show: boolean }) {
  return (
    <span role="status" className="inline-flex items-center gap-1 text-xs text-profit">
      {show && (
        <>
          <Check aria-hidden className="size-3.5" /> Saved
        </>
      )}
    </span>
  );
}

export function NotesCard({ tradeKey, initial }: { tradeKey: string; initial: string }) {
  const [notes, setNotes] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const dirty = notes !== initial;

  function submit(e: FormEvent) {
    e.preventDefault();
    start(async () => {
      await saveNotes(tradeKey, notes);
      setSaved(true);
    });
  }

  return (
    <Card>
      <form suppressHydrationWarning onSubmit={submit} className="flex flex-col gap-3">
        <h2 className="text-lg text-fg">Notes</h2>
        <Textarea
          label="What happened, and what would you do differently?"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setSaved(false);
          }}
          placeholder="Why I took it, how I managed it, what I learned…"
          maxLength={20000}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={pending} disabled={!dirty && !pending}>
            Save notes
          </Button>
          <Saved show={saved && !dirty} />
        </div>
      </form>
    </Card>
  );
}

export function TagsCard({ tradeKey, initial, suggestions }: { tradeKey: string; initial: string[]; suggestions: string[] }) {
  const [tags, setTags] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();

  function commit(next: string[]) {
    setTags(next);
    start(() => saveTags(tradeKey, next));
  }

  function add() {
    const t = draft.trim();
    if (!t || tags.includes(t)) return setDraft("");
    commit([...tags, t]);
    setDraft("");
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  }

  const unused = suggestions.filter((s) => !tags.includes(s)).slice(0, 8);

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg text-fg">Tags</h2>
        {pending && <span className="text-xs text-subtle">Saving…</span>}
      </div>
      <div className="flex flex-wrap gap-1.5" aria-live="polite">
        {tags.length === 0 && <p className="text-sm text-subtle">No tags yet. Tag the setup, market conditions or anything you want to compare later.</p>}
        {tags.map((t) => (
          <Tag key={t} name={t} onRemove={() => commit(tags.filter((x) => x !== t))} />
        ))}
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Add a tag"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            placeholder="e.g. EMA first hour, chased entry"
            maxLength={60}
            list="tag-suggestions"
          />
          <datalist id="tag-suggestions">
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <Button variant="secondary" onClick={add} disabled={!draft.trim()} icon={<Plus aria-hidden className="size-4" />}>
          Add
        </Button>
      </div>
      {unused.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-subtle">Used before:</span>
          {unused.map((s) => (
            <button suppressHydrationWarning
              key={s}
              type="button"
              onClick={() => commit([...tags, s])}
              className="rounded-sm border border-dashed border-border px-2 py-0.5 text-xs text-muted hover:border-border-input hover:text-fg"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}

export function PlanCard({
  tradeKey,
  stop,
  target,
  prefix,
}: {
  tradeKey: string;
  stop?: number;
  target?: number;
  prefix: string;
}) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | undefined>();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parse = (k: string) => {
      const v = String(fd.get(k) ?? "").trim();
      if (!v) return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : NaN;
    };
    const s = parse("stop");
    const t = parse("target");
    if (Number.isNaN(s) || Number.isNaN(t)) {
      setError("Enter amounts as positive numbers, or leave them blank.");
      return;
    }
    setError(undefined);
    start(async () => {
      await savePlan(tradeKey, s, t);
      setSaved(true);
    });
  }

  return (
    <Card>
      <form suppressHydrationWarning onSubmit={submit} onChange={() => setSaved(false)} className="flex flex-col gap-3" noValidate>
        <div>
          <h2 className="text-lg text-fg">Plan</h2>
          <p className="text-sm text-muted">The money you&apos;ll risk and aim to make on this trade. Risk {prefix}50 to make {prefix}150 is a 3R plan.</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Risk (stop)" name="stop" prefix={prefix} inputMode="decimal" defaultValue={stop ?? ""} error={error} />
          <Input label="Reward (target)" name="target" prefix={prefix} inputMode="decimal" defaultValue={target ?? ""} />
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" loading={pending}>
            Save plan
          </Button>
          <Saved show={saved} />
        </div>
      </form>
    </Card>
  );
}
