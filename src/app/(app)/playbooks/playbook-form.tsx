"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Archive, Check, Plus, X } from "lucide-react";
import { removePlaybook, savePlaybook, type PlaybookFormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input, Textarea, control } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { Banner } from "@/components/ui/feedback";
import { Dialog, DialogClose } from "@/components/ui/overlay";
import type { Playbook } from "@/lib/domain/types";

type Line = { key: number; id?: string; text: string };

/** New playbook (no `playbook`) or edit an existing one. */
export function PlaybookForm({ playbook }: { playbook?: Playbook }) {
  const [state, action, pending] = useActionState<PlaybookFormState, FormData>(savePlaybook, { status: "idle" });
  const next = useRef(1);
  const [lines, setLines] = useState<Line[]>(() =>
    playbook?.criteria.length
      ? playbook.criteria.map((c) => ({ key: next.current++, id: c.id, text: c.text }))
      : [{ key: next.current++, text: "" }],
  );
  const [edited, setEdited] = useState(false);
  const lastInput = useRef<HTMLInputElement>(null);
  const focusNew = useRef(false);

  // Focus the row "Add criterion" just created, once it is on screen.
  useEffect(() => {
    if (!focusNew.current) return;
    focusNew.current = false;
    lastInput.current?.focus();
  }, [lines]);

  function addLine() {
    setLines((ls) => [...ls, { key: next.current++, text: "" }]);
    setEdited(true);
    focusNew.current = true;
  }

  return (
    <Card>
      <form
        suppressHydrationWarning
        action={(fd) => {
          setEdited(false);
          return action(fd);
        }}
        onChange={() => setEdited(true)}
        className="flex flex-col gap-4"
      >
        {playbook && <input type="hidden" name="id" value={playbook.id} />}
        <h2 className="text-lg text-fg">{playbook ? "Edit playbook" : "New playbook"}</h2>
        <Input name="name" label="Name" defaultValue={playbook?.name ?? ""} placeholder="e.g. Opening range breakout" maxLength={80} required />
        <Textarea
          name="description"
          label="Description"
          hint="When it shows up, what the chart looks like, how you manage it."
          defaultValue={playbook?.description ?? ""}
          maxLength={5000}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-fg">Entry criteria</legend>
          <p className="text-xs text-muted">What has to be true before you take it. Each trade gets these as a checklist.</p>
          <ol className="flex flex-col gap-2">
            {lines.map((l, i) => (
              <li key={l.key} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-right text-xs text-subtle num">{i + 1}.</span>
                <input type="hidden" name="criterionId" value={l.id ?? ""} />
                <input
                  suppressHydrationWarning
                  ref={i === lines.length - 1 ? lastInput : undefined}
                  name="criterion"
                  aria-label={`Criterion ${i + 1}`}
                  defaultValue={l.text}
                  maxLength={200}
                  placeholder="e.g. Price above VWAP"
                  className={cn(control, "h-10 min-w-0 flex-1 px-3 text-sm")}
                />
                <button
                  suppressHydrationWarning
                  type="button"
                  aria-label={`Remove criterion ${i + 1}`}
                  onClick={() => {
                    setLines((ls) => ls.filter((x) => x.key !== l.key));
                    setEdited(true);
                  }}
                  className="grid size-8 shrink-0 place-items-center rounded-sm text-subtle hover:bg-surface-raised hover:text-fg"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            ))}
          </ol>
          <div>
            <Button type="button" variant="ghost" size="sm" onClick={addLine} icon={<Plus aria-hidden className="size-4" />}>
              Add criterion
            </Button>
          </div>
        </fieldset>

        {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={pending}>
            {playbook ? "Save playbook" : "Create playbook"}
          </Button>
          <span role="status" className="inline-flex items-center gap-1 text-xs text-profit">
            {state.status === "saved" && !edited && (
              <>
                <Check aria-hidden className="size-3.5" /> Saved
              </>
            )}
          </span>
          {playbook && <ArchiveButton id={playbook.id} name={playbook.name} />}
        </div>
      </form>
    </Card>
  );
}

function ArchiveButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <span className="ml-auto">
      <Dialog
        trigger={
          <Button type="button" variant="ghost" size="sm" loading={pending} icon={<Archive aria-hidden className="size-4" />}>
            Archive
          </Button>
        }
        title={`Archive ${name}?`}
        description="It disappears from your list and the trade picker. Trades already linked keep it, and their stats stay in Reports."
      >
        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="danger" onClick={() => start(() => removePlaybook(id))}>
              Archive playbook
            </Button>
          </DialogClose>
        </div>
      </Dialog>
    </span>
  );
}
