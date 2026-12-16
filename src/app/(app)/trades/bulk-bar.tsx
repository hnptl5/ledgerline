"use client";

import { useActionState, useEffect, useState } from "react";
import { bulkEdit, type BulkState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import { COMMON_MISTAKES, type Playbook } from "@/lib/domain/types";

export const BULK_FORM = "bulk-trades";
const boxes = () => document.querySelectorAll<HTMLInputElement>(`input[form="${BULK_FORM}"][name="key"]`);

/** Header checkbox: selects every trade shown. */
export function SelectAll() {
  const [state, setState] = useState<"none" | "some" | "all">("none");
  useEffect(() => {
    const sync = () => {
      const all = [...boxes()];
      const n = all.filter((b) => b.checked).length;
      setState(n === 0 ? "none" : n === all.length ? "all" : "some");
    };
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, []);
  return (
    <input
      suppressHydrationWarning
      type="checkbox"
      aria-label="Select every trade shown"
      className="size-4 accent-accent"
      checked={state === "all"}
      ref={(el) => {
        if (el) el.indeterminate = state === "some";
      }}
      onChange={(e) => {
        boxes().forEach((b) => (b.checked = e.target.checked));
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}

/** Actions for the selected trades: add a tag, add a mistake, set the playbook. */
export function BulkBar({ playbooks, tags, mistakes }: { playbooks: Playbook[]; tags: string[]; mistakes: string[] }) {
  const [state, action, pending] = useActionState<BulkState, FormData>(bulkEdit, { status: "idle" });
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sync = () => setCount([...boxes()].filter((b) => b.checked).length);
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, []);
  const mistakeList = [...new Set([...COMMON_MISTAKES, ...mistakes])];

  return (
    <Card className="hidden flex-col gap-3 md:flex">
      <form suppressHydrationWarning id={BULK_FORM} action={action} className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex min-w-36 flex-col gap-1 self-center">
          <span className="text-sm font-semibold text-fg num" aria-live="polite">
            {count} selected
          </span>
          {count > 0 ? (
            <button
              suppressHydrationWarning
              type="button"
              className="w-fit text-xs text-muted hover:text-fg"
              onClick={() => {
                boxes().forEach((b) => (b.checked = false));
                document.dispatchEvent(new Event("change"));
              }}
            >
              Clear selection
            </button>
          ) : (
            <span className="text-xs text-subtle">Tick trades to change them together</span>
          )}
        </div>
        <fieldset disabled={count === 0 || pending} className="flex items-end gap-2 disabled:opacity-50">
          <div className="w-44">
            <Input label="Tag" name="tag" placeholder="e.g. A+ setup" maxLength={60} list="bulk-tags" />
            <datalist id="bulk-tags">
              {tags.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <Button type="submit" name="op" value="tag" variant="secondary">
            Add tag
          </Button>
        </fieldset>
        <fieldset disabled={count === 0 || pending} className="flex items-end gap-2 disabled:opacity-50">
          <div className="w-48">
            <Input label="Mistake" name="mistake" placeholder="Choose or type" maxLength={60} list="bulk-mistakes" />
            <datalist id="bulk-mistakes">
              {mistakeList.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
          <Button type="submit" name="op" value="mistake" variant="secondary">
            Add mistake
          </Button>
        </fieldset>
        {playbooks.length > 0 && (
          <fieldset disabled={count === 0 || pending} className="flex items-end gap-2 disabled:opacity-50">
            <div className="w-48">
              <Select
                label="Playbook"
                name="playbook"
                defaultValue="none"
                options={[{ value: "none", label: "None" }, ...playbooks.map((p) => ({ value: p.id, label: p.name }))]}
              />
            </div>
            <Button type="submit" name="op" value="playbook" variant="secondary">
              Set playbook
            </Button>
          </fieldset>
        )}
      </form>
      {state.status === "done" && <Banner tone="info">{state.message}</Banner>}
      {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
    </Card>
  );
}
